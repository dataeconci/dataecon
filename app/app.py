import time
from flask import abort, Flask, render_template, redirect, url_for, flash, request, session, send_file, jsonify, send_from_directory
from flask_sqlalchemy import SQLAlchemy
from flask_login import LoginManager, UserMixin, login_user, login_required, logout_user, current_user
from flask_mail import Mail, Message
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from datetime import datetime, timedelta
from sqlalchemy import or_
from werkzeug.exceptions import HTTPException
import sib_api_v3_sdk
from sib_api_v3_sdk.rest import ApiException
from sib_api_v3_sdk import TransactionalEmailsApi, SendSmtpEmail, ApiClient, Configuration
from assistant_chat import chat_with_assistant, get_whatsapp_link
import os
import uuid
import requests
import json
import pandas as pd
import statsmodels.api as sm
from io import BytesIO
import base64
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import seaborn as sns
from itsdangerous import URLSafeTimedSerializer, SignatureExpired, BadSignature
import re
import sys
import traceback
from apscheduler.schedulers.background import BackgroundScheduler
from models.models import EconometricModels
from models.report_generator import create_econometric_report, create_latex_report
from models.analysis import (profile_columns, detect_structure_columns, analyze_problem, recommend, FAMILY_LABELS, FAMILY_ORDER)
from models.runners import run_model
from models.report_generic import create_report as create_generic_report, create_latex as create_generic_latex
from models.descriptive import build_data_report, build_conclusion, preprocess_section
from models.preprocess import preprocess_dataframe, clean_imported_dataframe
from models.robustness import run_robustness
import time as _time
import tempfile
import chardet
import boto3
from botocore.client import Config
from botocore.exceptions import ClientError
import psutil

# ==================== FONCTIONS DE LECTURE DE FICHIERS ====================

def detect_separator(file_path):
    """Détecter automatiquement le séparateur d'un fichier CSV"""
    try:
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            first_line = f.readline()
    except:
        with open(file_path, 'r', encoding='latin-1', errors='ignore') as f:
            first_line = f.readline()
    
    # Séparateurs possibles
    separators = [',', ';', '\t', '|', ' ']
    best_sep = ','
    max_count = 0
    
    for sep in separators:
        count = first_line.count(sep)
        if count > max_count:
            max_count = count
            best_sep = sep
    
    return best_sep

def detect_encoding(file_path):
    """Détecter l'encodage d'un fichier"""
    try:
        import chardet
        with open(file_path, 'rb') as f:
            raw_data = f.read(10000)
            result = chardet.detect(raw_data)
            return result['encoding'] or 'utf-8'
    except:
        return 'utf-8'

def read_data_file(file_path):
    """Lire un fichier de données avec détection automatique du séparateur et de l'encodage"""
    if file_path.endswith('.csv'):
        try:
            # Détecter l'encodage
            encoding = detect_encoding(file_path)
            # Détecter le séparateur
            sep = detect_separator(file_path)
            
            # Première tentative de lecture
            df = pd.read_csv(file_path, sep=sep, encoding=encoding)
            
            # Vérifier si toutes les données sont dans une seule colonne
            if len(df.columns) == 1:
                # Essayer avec un autre séparateur
                for alt_sep in [';', ',', '\t', '|']:
                    if alt_sep != sep:
                        try:
                            df_test = pd.read_csv(file_path, sep=alt_sep, encoding=encoding)
                            if len(df_test.columns) > 1:
                                df = df_test
                                break
                        except:
                            continue
            
            # Nettoyer les noms de colonnes (supprimer les espaces)
            df.columns = df.columns.str.strip()
            
            return df
            
        except Exception as e:
            print(f"Erreur lecture CSV: {e}", flush=True)
            # Dernier essai avec séparateur automatique
            try:
                return pd.read_csv(file_path, sep=None, engine='python', encoding='utf-8')
            except:
                return pd.read_csv(file_path, sep=';', encoding='utf-8')
    
    elif file_path.endswith(('.xlsx', '.xls')):
        return pd.read_excel(file_path)
    
    elif file_path.endswith('.dta'):
        return pd.read_stata(file_path)
    
    else:
        raise ValueError(f"Format de fichier non supporté: {file_path}")

def read_dataset_file(dataset):
    """Lire un dataset depuis R2 ou localement selon sa clé"""
    if not dataset or not dataset.file_path:
        return None
    
    # Si c'est une clé R2 (commence par 'datasets/')
    if dataset.file_path.startswith('datasets/'):
        return read_data_from_r2(dataset.file_path)
    else:
        # Ancien dataset stocké localement
        return read_data_file(dataset.file_path)


# ==================== CONFIGURATION ====================
app = Flask(__name__)
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'dev-secret-key-change-in-production')
from security import harden_config, init_security, password_problem, client_ip
harden_config(app)
ADMIN_EMAIL = (os.environ.get('ADMIN_EMAIL') or 'dataeconci@gmail.com').strip().lower()
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
app.config['REMEMBER_COOKIE_SAMESITE'] = 'Lax'
app.config['SQLALCHEMY_DATABASE_URI'] = os.environ.get('DATABASE_URL', 'postgresql://dataecon:dataecon123@db:5432/dataecon')
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['SQLALCHEMY_ENGINE_OPTIONS'] = {
    'pool_size': int(os.environ.get('DB_POOL_SIZE', 10)),
    'max_overflow': int(os.environ.get('DB_MAX_OVERFLOW', 10)),
    'pool_pre_ping': True,
    'pool_recycle': 1800,
}
app.config['UPLOAD_FOLDER'] = '/app/data'
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024  # 500MB max
app.config['SERVER_NAME'] = os.environ.get('SERVER_NAME')  # None en production, pas de restriction de domaine

# Interdire le cache navigateur et Cloudflare pour les pages dynamiques
@app.after_request
def add_no_cache_headers(response):
    if request.endpoint == 'static':
        response.headers['Cache-Control'] = 'public, max-age=86400'
        return response
    response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '0'
    return response

# ==================== FILTRE MARKDOWN ====================
import mistune
from markupsafe import Markup
from mistune import create_markdown

@app.template_filter('markdown')
def markdown_filter(text):
    """Convertir le markdown en HTML"""
    if not text:
        return ''
    markdown = create_markdown()
    return Markup(markdown(text))

# ==================== CONFIGURATION EMAIL ====================
app.config['MAIL_SERVER'] = 'smtp.gmail.com'
app.config['MAIL_PORT'] = 587
app.config['MAIL_USE_TLS'] = True
app.config['MAIL_USE_SSL'] = False
app.config['MAIL_USERNAME'] = 'dataeconci@gmail.com'
app.config['MAIL_PASSWORD'] = 'mptl yrfx pnvh fsqj'
app.config['MAIL_DEFAULT_SENDER'] = 'dataeconci@gmail.com'

# Sérializer pour les tokens
serializer = URLSafeTimedSerializer(app.config['SECRET_KEY'])
ALLOWED_EXTENSIONS = {'csv', 'xlsx', 'xls', 'dta'}

# ==================== CONFIGURATION BREVO API ====================
BREVO_API_KEY = os.environ.get('BREVO_API_KEY')

def brevo_send_email(to_email, to_name, subject, html_content):
    """Envoyer un email via l'API HTTP de Brevo (contourne le blocage SMTP de Render)"""
    if not BREVO_API_KEY:
        print("BREVO_API_KEY non configurée", flush=True)
        return False
    
    try:
        configuration = Configuration()
        configuration.api_key['api-key'] = BREVO_API_KEY
        
        api_instance = TransactionalEmailsApi(ApiClient(configuration))
        
        email = SendSmtpEmail(
            to=[{"email": to_email, "name": to_name}],
            sender={"email": "dataeconci@gmail.com", "name": "DataEcon.Ci"},
            subject=subject,
            html_content=html_content
        )
        
        api_instance.send_transac_email(email)
        print(f"Email envoyé à {to_email} via Brevo", flush=True)
        return True
    except ApiException as e:
        print(f"Erreur Brevo API: {e}", flush=True)
        return False
    except Exception as e:
        print(f"Erreur générale Brevo: {e}", flush=True)
        return False

# ==================== CONFIGURATION CLOUDFLARE R2 ====================
R2_ENDPOINT = os.environ.get('R2_ENDPOINT')
R2_ACCESS_KEY = os.environ.get('R2_ACCESS_KEY')
R2_SECRET_KEY = os.environ.get('R2_SECRET_KEY')
R2_BUCKET_NAME = os.environ.get('R2_BUCKET_NAME', 'dataecon-pdfs')

def get_r2_client():
    """Créer un client S3 compatible Cloudflare R2"""
    if not R2_ENDPOINT or not R2_ACCESS_KEY or not R2_SECRET_KEY:
        return None
    
    return boto3.client(
        's3',
        endpoint_url=R2_ENDPOINT,
        aws_access_key_id=R2_ACCESS_KEY,
        aws_secret_access_key=R2_SECRET_KEY,
        config=Config(signature_version='s3v4')
    )

def get_pdf_url(file_name):
    """Générer une URL présignée pour un PDF depuis R2"""
    client = get_r2_client()
    if not client:
        return None
    
    try:
        url = client.generate_presigned_url(
            'get_object',
            Params={'Bucket': R2_BUCKET_NAME, 'Key': file_name},
            ExpiresIn=3600
        )
        return url
    except Exception as e:
        print(f"Erreur R2: {e}", flush=True)
        return None

def upload_file_to_r2(local_path, r2_key):
    """Uploader un fichier vers Cloudflare R2"""
    client = get_r2_client()
    if not client:
        return False
    try:
        client.upload_file(local_path, R2_BUCKET_NAME, r2_key)
        print(f"Fichier uploadé vers R2: {r2_key}", flush=True)
        return True
    except Exception as e:
        print(f"Erreur upload R2: {e}", flush=True)
        return False

def download_file_from_r2(r2_key, local_path):
    """Télécharger un fichier depuis R2 vers un chemin local temporaire"""
    client = get_r2_client()
    if not client:
        return False
    try:
        os.makedirs(os.path.dirname(local_path), exist_ok=True)
        client.download_file(R2_BUCKET_NAME, r2_key, local_path)
        print(f"Fichier téléchargé depuis R2: {r2_key}", flush=True)
        return True
    except Exception as e:
        print(f"Erreur download R2: {e}", flush=True)
        return False

def read_data_from_r2(r2_key):
    """Télécharger un dataset depuis R2 et le lire dans un DataFrame"""
    import pandas as pd
    client = get_r2_client()
    if not client:
        return None
    try:
        # Télécharger le fichier dans un buffer mémoire
        from io import BytesIO
        response = client.get_object(Bucket=R2_BUCKET_NAME, Key=r2_key)
        file_content = response['Body'].read()
        buffer = BytesIO(file_content)
        
        # Lire selon l'extension
        if r2_key.lower().endswith('.csv'):
            # Détecter le séparateur
            buffer.seek(0)
            first_line = buffer.read(1000).decode('utf-8', errors='ignore')
            sep = ';' if first_line.count(';') > first_line.count(',') else ','
            buffer.seek(0)
            return pd.read_csv(buffer, sep=sep, encoding='utf-8')
        elif r2_key.lower().endswith(('.xlsx', '.xls')):
            return pd.read_excel(buffer)
        elif r2_key.lower().endswith('.dta'):
            return pd.read_stata(buffer)
        else:
            return None
    except Exception as e:
        print(f"Erreur lecture R2: {e}", flush=True)
        return None

# ==================== CONFIGURATION WAVE PAYMENT ====================
WAVE_API_URL = "https://pay.wave.com/api/v1"
WAVE_RETURN_URL = "http://localhost:5000/payment_callback"
WAVE_CANCEL_URL = "http://localhost:5000/payment_cancel"

SUBSCRIPTION_PLANS = {
    'free': {
        'name': 'Gratuit',
        'price': 0,
        'currency': 'XOF',
        'features': ['Cours Débutant']
    },
    'standard': {
        'name': 'Standard',
        'price': 5000,
        'currency': 'XOF',
        'features': ['Cours Débutant', 'Cours Intermédiaire'],
        'wave_link': 'https://pay.wave.com/m/M_ci_BBSbYjlQgoxi/c/ci'
    },
    'premium': {
        'name': 'Premium',
        'price': 15000,
        'currency': 'XOF',
        'features': ['Cours Débutant', 'Cours Intermédiaire', 'Cours Avancé', 'Données', 'Modèles'],
        'wave_link': 'https://pay.wave.com/m/M_ci_BBSbYjlQgoxi/c/ci'
    }
}

# ==================== INITIALISATION ====================
db = SQLAlchemy(app)
login_manager = LoginManager(app)
login_manager.login_view = 'login'
login_manager.login_message = 'Veuillez vous connecter pour accéder à cette page.'
mail = Mail(app)

# ==================== MODÈLES ====================
class User(UserMixin, db.Model):
    __tablename__ = 'user'
    __table_args__ = {'extend_existing': True}
    
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(200), nullable=False)
    first_name = db.Column(db.String(80))
    last_name = db.Column(db.String(80))
    phone = db.Column(db.String(20))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    is_admin = db.Column(db.Boolean, default=False)
    email_confirmed = db.Column(db.Boolean, default=False)
    email_confirmed_at = db.Column(db.DateTime)
    last_password_reset = db.Column(db.DateTime)
    reset_code = db.Column(db.String(5))
    reset_code_expires = db.Column(db.DateTime)
    profile_picture = db.Column(db.String(200))
    subscription_level = db.Column(db.String(20), default='free')
    subscription_expires_at = db.Column(db.DateTime)
    wave_payment_id = db.Column(db.String(100))
    is_subscription_active = db.Column(db.Boolean, default=False)
    reminder_sent = db.Column(db.Boolean, default=False)
    account_type = db.Column(db.String(12), default='particulier')
    org_id = db.Column(db.Integer, index=True)
    org_role = db.Column(db.String(10))
    
    def set_password(self, password):
        self.password_hash = generate_password_hash(password, method='pbkdf2:sha256')
    
    def check_password(self, password):
        return check_password_hash(self.password_hash, password)
    
    def has_access(self, course_level):
        """Vérifier si l'utilisateur a accès à un cours (tolérant aux variations d'encodage)"""
        if self.is_admin:
            return True
        
        # Normaliser le niveau : minuscules, sans espaces
        if not course_level:
            return False
        
        level_normalized = course_level.lower().strip()
        
        # Détecter "débutant" quel que soit l'encodage
        if 'butant' in level_normalized or 'butant' in course_level:
            return True
        
        # Intermédiaire et Avancé nécessitent un abonnement Standard ou Premium
        if self.subscription_level in ['standard', 'premium']:
            return True
        
        return False
    
    def can_download_pdf(self):
        if self.is_admin:
            return True
        if self.subscription_level in ['standard', 'premium']:
            return True
        return False
    
    def can_download_data(self):
        if self.is_admin:
            return True
        if self.subscription_level == 'premium':
            return True
        return False
    
    def can_upload_course(self):
        return self.is_admin
    
    def can_upload_data(self):
        return self.is_admin
    
    def can_access_data(self):
        if self.is_admin:
            return True
        return self.subscription_level == 'premium'
    
    def can_access_models(self):
        if self.is_admin:
            return True
        return self.subscription_level == 'premium'
    
    def get_subscription_name(self):
        return SUBSCRIPTION_PLANS.get(self.subscription_level, {}).get('name', 'Gratuit')

class Course(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text)
    level = db.Column(db.String(50))
    content = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    file_path = db.Column(db.String(200))
    file_name = db.Column(db.String(100))

class Dataset(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.Text)
    file_path = db.Column(db.String(200))
    file_name = db.Column(db.String(100))
    uploaded_by = db.Column(db.Integer, db.ForeignKey('user.id'))
    uploaded_at = db.Column(db.DateTime, default=datetime.utcnow)
    is_private = db.Column(db.Boolean, default=False)   # True : données personnelles d'un utilisateur, visibles de lui seul et supprimées après le rapport

# ==================== CONFIDENTIALITÉ DES DONNÉES UTILISATEUR ====================
PRIVATE_TTL_HOURS = int(os.environ.get('PRIVATE_DATA_TTL_HOURS', '24'))      # durée maximale de conservation d'un fichier privé
PRIVATE_MAX_MB = int(os.environ.get('PRIVATE_DATA_MAX_MB', '100'))


def public_datasets_query():
    """Jeux de données de la plateforme (publics) : jamais les données privées des utilisateurs."""
    return Dataset.query.filter(or_(Dataset.is_private.is_(False), Dataset.is_private.is_(None)))


def user_private_datasets():
    return Dataset.query.filter(Dataset.is_private.is_(True), Dataset.uploaded_by == current_user.id).order_by(Dataset.uploaded_at.desc()).all()


def get_dataset_for_user(dataset_id):
    """Retourne le jeu de données ou 404. Un jeu privé n'est accessible qu'à son propriétaire (administrateur compris : 404)."""
    ds = db.session.get(Dataset, int(dataset_id))
    if ds is None:
        abort(404)
    if ds.is_private and ds.uploaded_by != current_user.id:
        abort(404)
    return ds


def _delete_dataset_file(ds):
    if ds.file_path and ds.file_path.startswith('datasets/'):
        try:
            client = get_r2_client()
            if client:
                client.delete_object(Bucket=R2_BUCKET_NAME, Key=ds.file_path)
        except Exception as e:
            print(f"Suppression R2 impossible ({ds.file_path}): {e}", flush=True)
    elif ds.file_path and os.path.exists(ds.file_path):
        try:
            os.remove(ds.file_path)
        except Exception:
            pass


def purge_private_dataset(ds):
    """Supprime définitivement un jeu privé : fichier de stockage + ligne en base."""
    if ds is None or not ds.is_private:
        return False
    _delete_dataset_file(ds)
    db.session.delete(ds)
    db.session.commit()
    return True


def purge_report_files(report_id):
    """Supprime les fichiers temporaires d'un rapport (Word, LaTeX, configuration des scripts)."""
    if not report_id:
        return
    for ext in ('docx', 'tex', 'cfg.json'):
        path = f'/tmp/reports/{report_id}.{ext}'
        try:
            if os.path.exists(path):
                os.remove(path)
        except Exception:
            pass


def cleanup_expired_private():
    """Filet de sécurité : supprime les fichiers privés non utilisés au-delà de PRIVATE_TTL_HOURS et les rapports temporaires anciens."""
    try:
        limite = datetime.utcnow() - timedelta(hours=PRIVATE_TTL_HOURS)
        for ds in Dataset.query.filter(Dataset.is_private.is_(True), Dataset.uploaded_at < limite).all():
            purge_private_dataset(ds)
        import time as _t
        for d in ('/tmp/reports', '/tmp/uploads'):
            if os.path.isdir(d):
                for fn in os.listdir(d):
                    fp = os.path.join(d, fn)
                    try:
                        if os.path.isfile(fp) and _t.time() - os.path.getmtime(fp) > PRIVATE_TTL_HOURS * 3600:
                            os.remove(fp)
                    except Exception:
                        pass
    except Exception as e:
        print(f"Nettoyage des données privées: {e}", flush=True)
        db.session.rollback()


class Progress(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    course_id = db.Column(db.Integer, db.ForeignKey('course.id'))
    completed = db.Column(db.Boolean, default=False)
    progress_percent = db.Column(db.Integer, default=0)
    last_accessed = db.Column(db.DateTime, default=datetime.utcnow)

class Candidature(db.Model):
    __tablename__ = 'candidatures'
    id = db.Column(db.Integer, primary_key=True)
    offre_id = db.Column(db.Integer, nullable=False)
    offre_titre = db.Column(db.String(200), nullable=False)
    nom = db.Column(db.String(100), nullable=False)
    prenom = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), nullable=False)
    cv_filename = db.Column(db.String(255), nullable=False)
    lettre_filename = db.Column(db.String(255), nullable=False)
    date_postule = db.Column(db.DateTime, default=datetime.utcnow)
    statut = db.Column(db.String(50), default='En attente')

class DemandePaiement(db.Model):
    __tablename__ = 'demandes_paiement'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    username = db.Column(db.String(100), nullable=False)
    plan_demande = db.Column(db.String(50), nullable=False)
    montant = db.Column(db.Integer, nullable=False)
    date_demande = db.Column(db.DateTime, default=datetime.utcnow)
    statut = db.Column(db.String(20), default='En attente')

# ==================== FONCTIONS ====================
def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def send_email(to, subject, template, **kwargs):
    print(f"TENTATIVE D'ENVOI EMAIL: {to}", flush=True)
    print(f"Sujet: {subject}", flush=True)
    
    try:
        msg = Message(
            subject=subject,
            recipients=[to],
            html=render_template(template, **kwargs),
            sender=app.config['MAIL_DEFAULT_SENDER']
        )
        print(f"Message créé, envoi en cours...", flush=True)
        mail.send(msg)
        print(f"EMAIL ENVOYÉ AVEC SUCCÈS à {to}", flush=True)
        return True
    except Exception as e:
        print(f"ERREUR ENVOI EMAIL: {str(e)}", flush=True)
        traceback.print_exc()
        return False

def send_confirmation_email(user):
    """Envoyer un email de confirmation d'inscription via Brevo"""
    try:
        token = serializer.dumps(user.email, salt='email-confirm')
        confirm_url = url_for('confirm_email', token=token, _external=True)
        print(f"URL de confirmation: {confirm_url}", flush=True)
        
        html_content = render_template(
            'emails/confirm_email.html',
            user=user,
            confirm_url=confirm_url
        )
        
        return brevo_send_email(
            to_email=user.email,
            to_name=user.first_name or user.username,
            subject='Confirmez votre email - DataEcon.Ci',
            html_content=html_content
        )
    except Exception as e:
        print(f"Erreur dans send_confirmation_email: {str(e)}", flush=True)
        traceback.print_exc()
        return False

def send_reset_email(user):
    """Envoyer un email de réinitialisation de mot de passe via Brevo"""
    try:
        token = serializer.dumps(user.email, salt='password-reset')
        reset_url = url_for('reset_password', token=token, _external=True)
        print(f"URL de réinitialisation: {reset_url}", flush=True)
        
        html_content = render_template(
            'emails/reset_password.html',
            user=user,
            reset_url=reset_url
        )
        
        return brevo_send_email(
            to_email=user.email,
            to_name=user.first_name or user.username,
            subject='Réinitialisation du mot de passe - DataEcon.Ci',
            html_content=html_content
        )
    except Exception as e:
        print(f"Erreur dans send_reset_email: {str(e)}", flush=True)
        traceback.print_exc()
        return False

def generate_reset_code():
    """Générer un code aléatoire à 5 chiffres (générateur cryptographique)"""
    import secrets
    return str(10000 + secrets.randbelow(90000))

def send_reset_code_email(user, code):
    """Envoyer un email avec le code de réinitialisation via Brevo"""
    try:
        html_content = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
        </head>
        <body style="font-family: Arial, sans-serif; background: #f4f6f9; padding: 40px;">
            <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 20px; padding: 40px; box-shadow: 0 10px 40px rgba(0,0,0,0.08);">
                <h1 style="color: #1a2a6c; text-align: center;">DataEcon.Ci</h1>
                <h2 style="color: #1a2a6c;">Réinitialisation du mot de passe </h2>
                <p>Bonjour {user.first_name or user.username},</p>
                <p>Vous avez demandé la réinitialisation de votre mot de passe. Voici votre code de vérification :</p>
                <div style="text-align: center; margin: 30px 0;">
                    <div style="display: inline-block; background: #1a2a6c; color: white; padding: 20px 40px; border-radius: 12px; font-size: 2.5rem; font-weight: bold; letter-spacing: 10px;">
                        {code}
                    </div>
                </div>
                <p style="color: #555;">Ce code est valable pendant <strong>15 minutes</strong>.</p>
                <p style="color: #555;">Si vous n'avez pas demandé cette réinitialisation, ignorez cet email.</p>
                <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
                <p style="color: #999; font-size: 12px; text-align: center;">© 2026 DataEcon.Ci - Tous droits réservés</p>
            </div>
        </body>
        </html>
        """
        
        return brevo_send_email(
            to_email=user.email,
            to_name=user.first_name or user.username,
            subject='Votre code de réinitialisation - DataEcon.Ci',
            html_content=html_content
        )
    except Exception as e:
        print(f"Erreur envoi code: {e}", flush=True)
        traceback.print_exc()
        return False

def is_valid_email(email):
    pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    return re.match(pattern, email) is not None

@login_manager.user_loader
def load_user(user_id):
    return db.session.get(User, int(user_id))

# ==================== TÂCHES AUTOMATISÉES ====================
def check_subscription_reminders():
    """Envoyer un rappel 3 jours avant l'expiration"""
    with app.app_context():
        print("Vérification des rappels d'abonnement...", flush=True)
        seuil = datetime.utcnow() + timedelta(days=3)
        users_to_remind = User.query.filter(
            User.subscription_level.in_(['standard', 'premium']),
            User.is_subscription_active == True,
            User.subscription_expires_at <= seuil,
            User.subscription_expires_at > datetime.utcnow(),
            User.reminder_sent == False
        ).all()

        for user in users_to_remind:
            try:
                jours_restants = (user.subscription_expires_at - datetime.utcnow()).days
                html_content = render_template(
                    'emails/subscription_reminder.html',
                    user=user,
                    jours_restants=jours_restants,
                    expire_date=user.subscription_expires_at.strftime('%d/%m/%Y'),
                    subscription_url=url_for('subscription', _external=True)
                )
                brevo_send_email(
                    to_email=user.email,
                    to_name=user.first_name or user.username,
                    subject="Votre abonnement DataEcon.Ci expire bientôt",
                    html_content=html_content
                )
                user.reminder_sent = True
                db.session.commit()
                print(f"Rappel envoyé à {user.email}", flush=True)
            except Exception as e:
                print(f"Erreur envoi rappel à {user.email}: {e}", flush=True)

def downgrade_expired_subscriptions():
    """Repasser en Gratuit les abonnements expirés"""
    with app.app_context():
        print("Vérification des abonnements expirés...", flush=True)
        expired_users = User.query.filter(
            User.subscription_level.in_(['standard', 'premium']),
            User.is_subscription_active == True,
            User.subscription_expires_at <= datetime.utcnow()
        ).all()

        for user in expired_users:
            user.subscription_level = 'free'
            user.is_subscription_active = False
            user.subscription_expires_at = None
            user.reminder_sent = False
            db.session.commit()
            print(f"{user.username} repassé en Gratuit (abonnement expiré)", flush=True)

            try:
                html_content = render_template(
                    'emails/subscription_expired.html',
                    user=user,
                    subscription_url=url_for('subscription', _external=True)
                )
                brevo_send_email(
                    to_email=user.email,
                    to_name=user.first_name or user.username,
                    subject="Votre abonnement DataEcon.Ci a expiré",
                    html_content=html_content
                )
            except Exception as e:
                print(f"Erreur envoi email expiration à {user.email}: {e}", flush=True)

# ==================== ROUTES ====================
@app.route('/')
def index():
    """Page d'accueil avec statistiques dynamiques"""
    try:
        total_courses = Course.query.count()
        total_users = User.query.count()
        total_datasets = public_datasets_query().count()
    except Exception as e:
        print(f"Erreur stats: {e}", flush=True)
        total_courses = 0
        total_users = 0
        total_datasets = 0
    
    # Récupérer les 3 derniers cours
    try:
        latest_courses = Course.query.order_by(Course.created_at.desc()).limit(3).all()
    except:
        latest_courses = []
    
    return render_template(
        'index.html',
        total_courses=total_courses,
        total_users=total_users,
        total_datasets=total_datasets,
        latest_courses=latest_courses
    )

def _register_page(**kw):
    return render_template('register.html', sectors=ENT_SECTEURS, sizes=ENT_TAILLES, objectifs=ENT_OBJECTIFS,
                           join_code=(request.values.get('code') or '').strip().upper(), **kw)


@app.route('/register', methods=['GET', 'POST'])
def register():
    if request.method == 'POST':
        username = request.form.get('username')
        email = request.form.get('email')
        password = request.form.get('password')
        first_name = request.form.get('first_name')
        last_name = request.form.get('last_name')
        phone = request.form.get('phone')
        account_type = 'entreprise' if request.form.get('account_type') == 'entreprise' else 'particulier'

        if app.config['sec_limited']('register', client_ip(), 10, 60):
            flash("Trop d'inscriptions depuis votre connexion. Réessayez dans une heure.", 'danger')
            return _register_page()
        app.config['sec_hit']('register', client_ip())
        username = (username or '').strip()
        email = (email or '').strip().lower()
        if not re.fullmatch(r'[A-Za-z0-9_.-]{3,40}', username):
            flash("Nom d'utilisateur invalide : 3 à 40 caractères (lettres, chiffres, point, tiret, souligné).", 'danger')
            return _register_page()
        pw_msg = password_problem(password, username)
        if pw_msg:
            flash(pw_msg, 'danger')
            return _register_page()

        print(f"Inscription reçue ({account_type})", flush=True)

        if not is_valid_email(email):
            flash('Veuillez entrer un email valide.', 'danger')
            return _register_page()

        user_exists = User.query.filter_by(username=username).first()
        email_exists = User.query.filter_by(email=email).first()

        if user_exists:
            flash('Ce nom d\'utilisateur est déjà pris.', 'danger')
            return _register_page()

        if email_exists:
            flash('Cet email est déjà utilisé.', 'danger')
            return _register_page()

        company = (request.form.get('company_name') or '').strip()
        join_code = (request.form.get('join_code') or '').strip()
        purposes = request.form.getlist('purposes')
        if account_type == 'entreprise':
            if join_code:
                if not Organization_exists(join_code):
                    flash("Ce code d'invitation n'existe pas. Vérifiez-le auprès de votre responsable.", 'danger')
                    return _register_page()
            else:
                if not company:
                    flash("Indiquez le nom de votre entreprise.", 'danger')
                    return _register_page()
                if not request.form.get('sector'):
                    flash("Indiquez le domaine d'activité de votre entreprise.", 'danger')
                    return _register_page()
                if not [p for p in purposes if p in ENT_OBJECTIFS]:
                    flash("Indiquez l'objectif de la création du compte (formation, analyse de données ou consulting).", 'danger')
                    return _register_page()

        user = User(
            username=username,
            email=email,
            first_name=first_name,
            last_name=last_name,
            phone=phone,
            email_confirmed=False,
            subscription_level='free',
            is_subscription_active=False,
            account_type='particulier'
        )
        user.set_password(password)
        db.session.add(user)
        db.session.flush()
        if account_type == 'entreprise':
            if join_code:
                app.config['ent_join_org'](user, join_code)
            else:
                app.config['ent_create_org'](user, company, request.form.get('sector'), request.form.get('size') or 'tpe',
                                             purposes, (request.form.get('country') or '').strip()[:80], (request.form.get('city') or '').strip()[:80])
        db.session.commit()
        print("Utilisateur créé en base de données", flush=True)

        email_sent = send_confirmation_email(user)
        if email_sent:
            flash('Inscription réussie ! Un email de confirmation vous a été envoyé.', 'success')
        else:
            flash('Inscription réussie ! Mais l\'email de confirmation n\'a pas pu être envoyé.', 'warning')

        return redirect(url_for('login'))

    return _register_page()


def Organization_exists(code):
    return ENT_MODELS['Organization'].query.filter_by(invite_code=(code or '').strip().upper()).first() is not None

@app.route('/confirm/<token>')
def confirm_email(token):
    try:
        email = serializer.loads(token, salt='email-confirm', max_age=86400)
    except SignatureExpired:
        flash('Le lien de confirmation a expiré. Veuillez vous réinscrire.', 'danger')
        return redirect(url_for('register'))
    except BadSignature:
        flash('Lien de confirmation invalide.', 'danger')
        return redirect(url_for('register'))

    user = User.query.filter_by(email=email).first()
    if user:
        if user.email_confirmed:
            flash('Votre email est déjà confirmé. Vous pouvez vous connecter.', 'info')
        else:
            user.email_confirmed = True
            user.email_confirmed_at = datetime.utcnow()
            db.session.commit()
            flash('Votre email a été confirmé avec succès ! Vous pouvez maintenant vous connecter.', 'success')
        return redirect(url_for('login'))
    else:
        flash('Utilisateur non trouvé.', 'danger')
        return redirect(url_for('register'))

@app.route('/reset_password_request', methods=['GET', 'POST'])
def reset_password_request():
    """Demander un code de réinitialisation par email"""
    if request.method == 'POST':
        email = (request.form.get('email') or '').strip().lower()[:160]
        ip = client_ip()
        lim, hit = app.config['sec_limited'], app.config['sec_hit']
        if lim('reset_req', 'ip:' + ip, 6, 60) or lim('reset_req', 'e:' + email, 3, 60):
            flash('Trop de demandes. Réessayez dans une heure.', 'danger')
            return render_template('reset_password_request.html'), 429
        hit('reset_req', 'ip:' + ip)
        hit('reset_req', 'e:' + email)
        user = User.query.filter(db.func.lower(User.email) == email).first() if email else None
        if user:
            code = generate_reset_code()
            user.reset_code = code
            user.reset_code_expires = datetime.utcnow() + timedelta(minutes=15)
            db.session.commit()
            send_reset_code_email(user, code)
        # Même réponse que le compte existe ou non (pas d'énumération des comptes)
        flash('Si cette adresse est enregistrée, un code de vérification à 5 chiffres vient de lui être envoyé.', 'info')
        return redirect(url_for('verify_code', email=email))

    return render_template('reset_password_request.html')


@app.route('/verify_code/<email>', methods=['GET', 'POST'])
def verify_code(email):
    """Vérifier le code à 5 chiffres"""
    email = (email or '').strip().lower()[:160]
    if request.method == 'POST':
        ip = client_ip()
        lim, hit = app.config['sec_limited'], app.config['sec_hit']
        if lim('code_fail', 'e:' + email, 5, 15) or lim('code_fail', 'ip:' + ip, 20, 15):
            user = User.query.filter(db.func.lower(User.email) == email).first()
            if user and user.reset_code:
                user.reset_code = None
                user.reset_code_expires = None
                db.session.commit()
            flash('Trop de tentatives. Le code a été annulé : veuillez refaire une demande.', 'danger')
            return redirect(url_for('reset_password_request'))
        code_saisi = (request.form.get('code') or '').strip()
        user = User.query.filter(db.func.lower(User.email) == email).first()
        valid = bool(user and user.reset_code and app.config['sec_compare'](code_saisi, user.reset_code)
                     and not (user.reset_code_expires and user.reset_code_expires < datetime.utcnow()))
        if not valid:
            hit('code_fail', 'e:' + email)
            hit('code_fail', 'ip:' + ip)
            flash('Code incorrect ou expiré.', 'danger')
            return render_template('verify_code.html', email=email)
        # Code correct : on mémorise la vérification dans la session (valable 15 minutes)
        session['reset_ok'] = {'email': email, 'code': user.reset_code, 'ts': time.time()}
        app.config['sec_clear']('code_fail', 'e:' + email)
        return redirect(url_for('set_new_password', email=email))

    return render_template('verify_code.html', email=email)


@app.route('/set_new_password/<email>', methods=['GET', 'POST'])
def set_new_password(email):
    """Définir un nouveau mot de passe, uniquement après validation du code dans cette session"""
    email = (email or '').strip().lower()[:160]
    ok = session.get('reset_ok') or {}
    user = User.query.filter(db.func.lower(User.email) == email).first()
    if (not user or ok.get('email') != email or time.time() - float(ok.get('ts', 0)) > 900
            or not user.reset_code or not app.config['sec_compare'](ok.get('code'), user.reset_code)
            or (user.reset_code_expires and user.reset_code_expires < datetime.utcnow())):
        session.pop('reset_ok', None)
        flash('Session invalide ou expirée. Veuillez recommencer la procédure.', 'danger')
        return redirect(url_for('reset_password_request'))

    if request.method == 'POST':
        password = request.form.get('password') or ''
        password_confirm = request.form.get('password_confirm') or ''

        if password != password_confirm:
            flash('Les mots de passe ne correspondent pas.', 'danger')
            return render_template('set_new_password.html', email=email)

        pw_msg = password_problem(password, user.username)
        if pw_msg:
            flash(pw_msg, 'danger')
            return render_template('set_new_password.html', email=email)

        user.set_password(password)
        user.last_password_reset = datetime.utcnow()
        user.reset_code = None
        user.reset_code_expires = None
        db.session.commit()
        session.pop('reset_ok', None)

        flash('Votre mot de passe a été réinitialisé avec succès ! Connectez-vous.', 'success')
        return redirect(url_for('login'))

    return render_template('set_new_password.html', email=email)

@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = (request.form.get('username') or '').strip()[:80]
        password = request.form.get('password') or ''
        ip = client_ip()
        k_pair, k_user, k_ip = 'up:%s:%s' % (ip, username.lower()), 'u:%s' % username.lower(), 'ip:%s' % ip
        lim = app.config['sec_limited']
        if lim('login_fail', k_pair, 5, 15) or lim('login_fail', k_user, 25, 15) or lim('login_fail', k_ip, 40, 15):
            flash('Trop de tentatives de connexion. Réessayez dans 15 minutes.', 'danger')
            return render_template('login.html'), 429
        user = User.query.filter_by(username=username).first()

        if user and user.check_password(password):
            if not user.email_confirmed:
                flash('Veuillez confirmer votre email avant de vous connecter.', 'warning')
                return render_template('login.html')
            app.config['sec_clear']('login_fail', k_pair)
            login_user(user)
            flash(f'Bienvenue {user.first_name} !', 'success')
            if getattr(user, 'account_type', None) == 'entreprise' and user.org_id and not user.is_admin:
                return redirect(url_for('ent.home'))
            return redirect(url_for('dashboard'))

        for k in (k_pair, k_user, k_ip):
            app.config['sec_hit']('login_fail', k)
        flash('Identifiants incorrects.', 'danger')

    return render_template('login.html')

@app.route('/profile', methods=['GET', 'POST'])
@login_required
def profile():
    """Page de profil utilisateur"""
    if request.method == 'POST':
        # Récupérer les données du formulaire
        first_name = request.form.get('first_name', '').strip()
        last_name = request.form.get('last_name', '').strip()
        phone = request.form.get('phone', '').strip()
        new_email = request.form.get('email', '').strip().lower()
        
        # Validation
        if not first_name or not last_name:
            flash('Le prénom et le nom sont obligatoires.', 'danger')
            return redirect(url_for('profile'))
        
        if not is_valid_email(new_email):
            flash('Email invalide.', 'danger')
            return redirect(url_for('profile'))
        
        # Vérifier si l'email est déjà utilisé par un autre utilisateur
        if new_email != current_user.email:
            email_exists = User.query.filter_by(email=new_email).first()
            if email_exists:
                flash('Cet email est déjà utilisé par un autre compte.', 'danger')
                return redirect(url_for('profile'))
        
        # Mettre à jour les infos
        current_user.first_name = first_name
        current_user.last_name = last_name
        current_user.phone = phone
        current_user.email = new_email
        
        # Gestion de la photo de profil
        file = request.files.get('profile_picture')
        if file and file.filename:
            allowed_ext = {'png', 'jpg', 'jpeg', 'gif', 'webp'}
            ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''
            
            if ext in allowed_ext:
                # Créer le dossier si nécessaire
                upload_dir = '/app/data/profiles'
                os.makedirs(upload_dir, exist_ok=True)
                
                # Nom unique
                filename = secure_filename(f"user_{current_user.id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.{ext}")
                filepath = os.path.join(upload_dir, filename)
                file.save(filepath)
                
                # Supprimer l'ancienne photo
                if current_user.profile_picture and os.path.exists(current_user.profile_picture):
                    try:
                        os.remove(current_user.profile_picture)
                    except:
                        pass
                
                current_user.profile_picture = filepath
            else:
                flash('Format d\'image non supporté. Utilisez PNG, JPG, JPEG, GIF ou WEBP.', 'warning')
        
        db.session.commit()
        flash('Votre profil a été mis à jour avec succès !', 'success')
        return redirect(url_for('profile'))
    
    return render_template('profile.html', user=current_user)


@app.route('/profile/picture')
@login_required
def profile_picture():
    """Servir la photo de profil de l'utilisateur connecté"""
    if current_user.profile_picture and os.path.exists(current_user.profile_picture):
        return send_file(current_user.profile_picture)
    # Image par défaut (avatar générique)
    return redirect('https://ui-avatars.com/api/?name=' + current_user.first_name + '+' + current_user.last_name + '&size=200&background=1a2a6c&color=fff')

@app.route('/api/chat', methods=['POST'])
def api_chat():
    """API du chatbot - Assistant en ligne"""
    try:
        data = request.get_json()
        user_message = data.get('message', '').strip()
        
        if not user_message:
            return jsonify({
                'success': False,
                'response': 'Veuillez entrer un message.',
                'needs_whatsapp': False
            })
        
        # Réponse de l'assistant
        response_text, needs_whatsapp = chat_with_assistant(user_message)
        
        return jsonify({
            'success': True,
            'response': response_text,
            'needs_whatsapp': needs_whatsapp,
            'whatsapp_link': get_whatsapp_link() if needs_whatsapp else None
        })
    
    except Exception as e:
        print(f"Erreur chatbot: {e}", flush=True)
        import traceback
        traceback.print_exc()
        return jsonify({
            'success': False,
            'response': 'Une erreur est survenue. Veuillez réessayer ou contacter l\'admin.',
            'needs_whatsapp': True,
            'whatsapp_link': get_whatsapp_link()
        })

@app.route('/logout')
@login_required
def logout():
    logout_user()
    flash('Vous êtes déconnecté.', 'info')
    return redirect(url_for('index'))

@app.route('/dashboard')
@login_required
def dashboard():
    courses = Course.query.all()
    datasets = public_datasets_query().all()
    progress = Progress.query.filter_by(user_id=current_user.id).all()

    completed_count = sum(1 for p in progress if p.completed)
    total_courses = len(courses)

    return render_template('dashboard.html',
                         courses=courses,
                         datasets=datasets,
                         progress=progress,
                         completed_count=completed_count,
                         total_courses=total_courses)

@app.route('/courses')
@login_required
def courses():
    all_courses = Course.query.all()
    accessible_courses = []
    for course in all_courses:
        if current_user.has_access(course.level):
            accessible_courses.append(course)
    return render_template('courses.html', courses=accessible_courses)

@app.route('/course/<int:course_id>')
@login_required
def course_detail(course_id):
    course = Course.query.get_or_404(course_id)
    
    if not current_user.has_access(course.level):
        flash('Vous devez avoir un abonnement Premium pour accéder à ce cours.', 'warning')
        return redirect(url_for('subscription'))
    
    progress = Progress.query.filter_by(user_id=current_user.id, course_id=course_id).first()
    if not progress:
        progress = Progress(user_id=current_user.id, course_id=course_id)
        db.session.add(progress)
    
    progress.last_accessed = datetime.utcnow()
    db.session.commit()
    
    return render_template('course_detail.html', 
                         course=course, 
                         progress=[progress],
                         can_download_pdf=current_user.can_download_pdf())

@app.route('/datasets')
@login_required
def datasets():
    if not current_user.can_access_data():
        flash('Vous devez avoir un abonnement Premium pour accéder aux données.', 'warning')
        return redirect(url_for('subscription'))
    
    datasets = public_datasets_query().all()
    return render_template('datasets.html', datasets=datasets)

# ----------------------------------------------------------------------------
# Catalogue WDI (Banque mondiale)
# ----------------------------------------------------------------------------
import wdi as _wdi


@app.route('/donnees/wdi')
@login_required
def wdi_catalog():
    if not current_user.can_access_data():
        flash('Vous devez avoir un abonnement Premium pour accéder aux données.', 'warning')
        return redirect(url_for('subscription'))
    return render_template('wdi_catalog.html', catalog=_wdi.CATALOG, countries=_wdi.COUNTRIES, groups=_wdi.GROUPS,
                           year_max=datetime.now().year - 1)


@app.route('/donnees/wdi/search')
@login_required
def wdi_search():
    if not current_user.can_access_data():
        return jsonify([]), 403
    return jsonify(_wdi.search_indicators(request.args.get('q', '')))


@app.route('/donnees/wdi/import', methods=['POST'])
@login_required
def wdi_import():
    if not current_user.can_access_data():
        flash('Vous devez avoir un abonnement Premium pour accéder aux données.', 'warning')
        return redirect(url_for('subscription'))
    codes = [c.strip() for c in request.form.getlist('indicators') if c.strip()]
    for extra in re.split(r'[\s,;]+', request.form.get('extra_codes', '')):
        if re.fullmatch(r'[A-Za-z0-9_.]{3,40}', extra or ''):
            codes.append(extra)
    codes = list(dict.fromkeys(codes))[:15]
    countries = set(c for c in request.form.getlist('countries') if re.fullmatch(r'[A-Z]{3}', c))
    for g in request.form.getlist('groups'):
        if g in _wdi.GROUPS:
            countries.update(_wdi.GROUPS[g][1])
    countries = sorted(countries)[:60]
    try:
        y0 = int(request.form.get('year_from', 2000))
        y1 = int(request.form.get('year_to', datetime.now().year - 1))
    except ValueError:
        y0, y1 = 2000, datetime.now().year - 1
    y0, y1 = max(1960, min(y0, y1)), min(datetime.now().year, max(y0, y1))
    if not codes or not countries:
        flash('Choisissez au moins un indicateur et un pays (ou un groupe de pays).', 'danger')
        return redirect(url_for('wdi_catalog'))
    mode = request.form.get('mode', 'csv')
    if mode == 'analyse' and not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium pour analyser des données.', 'warning')
        return redirect(url_for('subscription'))
    try:
        df, errors = _wdi.build_panel(codes, countries, y0, y1)
    except Exception as e:
        flash(f"Impossible de récupérer les données WDI : {e}", 'danger')
        return redirect(url_for('wdi_catalog'))
    if len(df) == 0:
        flash("Aucune observation disponible pour cette sélection (essayez une autre période ou d'autres indicateurs).", 'warning')
        return redirect(url_for('wdi_catalog'))
    if errors:
        flash('Indicateurs non récupérés : ' + ' ; '.join(errors)[:300], 'warning')
    stamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    filename = f'wdi_{stamp}.csv'
    if mode != 'analyse':
        buf = BytesIO(df.to_csv(index=False, encoding='utf-8-sig').encode('utf-8-sig'))
        return send_file(buf, as_attachment=True, download_name=filename, mimetype='text/csv')
    local_dir = '/tmp/uploads'
    os.makedirs(local_dir, exist_ok=True)
    local_path = os.path.join(local_dir, f"{current_user.id}_{stamp}_{filename}")
    df.to_csv(local_path, index=False)
    try:
        key = f"datasets/private/{current_user.id}/{stamp}_{filename}"
        if not upload_file_to_r2(local_path, key):
            flash("Erreur d'envoi vers le stockage sécurisé. Réessayez dans un instant.", 'danger')
            return redirect(url_for('wdi_catalog'))
        ds = Dataset(name=f'WDI {y0}-{y1} ({len(countries)} pays, {len(codes)} indicateurs)',
                     description='Données WDI importées (privées)', file_path=key, file_name=filename,
                     uploaded_by=current_user.id, is_private=True)
        db.session.add(ds)
        db.session.commit()
    finally:
        try:
            os.remove(local_path)
        except Exception:
            pass
    flash(f'{len(df)} observations WDI importées (pays = « pays », temps = « annee »). Choisissez maintenant la variable cible.', 'success')
    return redirect(url_for('models_list', dataset=ds.id))


@app.route('/upload_dataset', methods=['POST'])
@login_required
def upload_dataset():
    if not current_user.can_upload_data():
        flash('Seul l\'administrateur peut ajouter des données.', 'danger')
        return redirect(url_for('datasets'))

    if 'file' not in request.files:
        flash('Aucun fichier sélectionné.', 'danger')
        return redirect(url_for('datasets'))

    file = request.files['file']
    name = request.form.get('name')
    description = request.form.get('description')

    if file.filename == '':
        flash('Aucun fichier sélectionné.', 'danger')
        return redirect(url_for('datasets'))

    if file and allowed_file(file.filename):
        filename = secure_filename(file.filename)
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        new_filename = f"{timestamp}_{filename}"
        
        # Sauvegarder localement (temporaire)
        local_dir = '/tmp/uploads'
        os.makedirs(local_dir, exist_ok=True)
        local_path = os.path.join(local_dir, new_filename)
        file.save(local_path)
        
        # Vérifier que le fichier est lisible
        try:
            df = read_data_file(local_path)
            print(f"Fichier validé: {filename} ({len(df)} lignes, {len(df.columns)} colonnes)", flush=True)
        except Exception as e:
            flash(f'Erreur lors de la lecture du fichier: {str(e)}', 'danger')
            if os.path.exists(local_path):
                os.remove(local_path)
            return redirect(url_for('datasets'))
        
        # Uploader vers Cloudflare R2
        r2_key = f"datasets/{new_filename}"
        if upload_file_to_r2(local_path, r2_key):
            # Supprimer le fichier local
            try:
                os.remove(local_path)
            except:
                pass
            
            # Sauvegarder dans la base avec la clé R2
            dataset = Dataset(
                name=name or filename,
                description=description,
                file_path=r2_key,  # On stocke la clé R2
                file_name=filename,
                uploaded_by=current_user.id
            )
            db.session.add(dataset)
            db.session.commit()
            
            flash(f'Fichier "{filename}" importé avec succès sur le cloud !', 'success')
        else:
            flash('Erreur lors de l\'upload vers le cloud. Vérifiez la configuration R2.', 'danger')
            if os.path.exists(local_path):
                os.remove(local_path)
    else:
        flash('Format de fichier non supporté. Utilisez CSV, Excel ou Stata.', 'danger')

    return redirect(url_for('datasets'))

@app.route('/view_dataset/<int:dataset_id>')
@login_required
def view_dataset(dataset_id):
    if not current_user.can_access_data():
        flash('Vous devez avoir un abonnement Premium pour accéder aux données.', 'warning')
        return redirect(url_for('subscription'))
    
    dataset = get_dataset_for_user(dataset_id)

    try:
        # Lire le dataset (depuis R2 ou local selon le stockage)
        df = read_dataset_file(dataset)
        
        if df is None:
            flash('Erreur lors de la lecture du fichier.', 'danger')
            return redirect(url_for('datasets'))

        table_html = df.head(20).to_html(classes='table table-striped')
        columns = list(df.columns)
        shape = df.shape
        stats = df.describe().to_html(classes='table table-striped')

        plt.figure(figsize=(12, 6))
        df_numeric = df.select_dtypes(include=['float64', 'int64'])
        if len(df_numeric.columns) >= 2:
            sns.heatmap(df_numeric.corr(), annot=True, cmap='coolwarm', center=0)
            plt.title('Matrice de corrélation')
            plot_path = '/tmp/plot.png'
            plt.savefig(plot_path, bbox_inches='tight')
            plt.close()

            with open(plot_path, 'rb') as f:
                plot_data = base64.b64encode(f.read()).decode('utf-8')
            plot_url = f'data:image/png;base64,{plot_data}'
        else:
            plot_url = None

        return render_template('view_dataset.html',
                             dataset=dataset,
                             table=table_html,
                             columns=columns,
                             rows=shape[0],
                             cols=shape[1],
                             stats=stats,
                             plot_url=plot_url)

    except Exception as e:
        flash(f'Erreur lors de la lecture du fichier: {str(e)}', 'danger')
        return redirect(url_for('datasets'))

@app.route('/analytics')
@login_required
def analytics():
    if not current_user.can_access_data():
        flash('Vous devez avoir un abonnement Premium pour accéder aux analyses.', 'warning')
        return redirect(url_for('subscription'))
    
    datasets = public_datasets_query().all()
    dataset_stats = []

    for ds in datasets:
        try:
            df = read_dataset_file(ds)
            dataset_stats.append({
                'id': ds.id,
                'name': ds.name,
                'rows': len(df),
                'columns': len(df.columns),
                'numeric_cols': len(df.select_dtypes(include=['float64', 'int64']).columns)
            })
        except:
            pass

    return render_template('analytics.html', dataset_stats=dataset_stats)

@app.route('/econometric_model', methods=['GET', 'POST'])
@login_required
def econometric_model():
    if not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium pour utiliser les modèles.', 'warning')
        return redirect(url_for('subscription'))
    if request.method == 'GET':
        return redirect(url_for('models_list', dataset=request.args.get('dataset', '')))
    
    result_html = None
    model_info = None

    if request.method == 'POST':
        dataset_id = request.form.get('dataset_id')
        dependent = request.form.get('dependent')
        independent = request.form.get('independent')

        dataset = get_dataset_for_user(dataset_id)
        if dataset:
            try:
                df = read_dataset_file(dataset)

                indep_vars = [v.strip() for v in independent.split(',')]
                X = df[indep_vars]
                X = sm.add_constant(X)
                y = df[dependent]

                model = sm.OLS(y, X).fit()

                model_info = {
                    'dependent': dependent,
                    'independent': indep_vars,
                    'r_squared': round(model.rsquared, 4),
                    'adj_r_squared': round(model.rsquared_adj, 4),
                    'f_stat': round(model.fvalue, 2),
                    'f_pvalue': round(model.f_pvalue, 4),
                    'nobs': int(model.nobs)
                }

                coef_html = model.summary().tables[1].as_html()
                result_html = coef_html

            except Exception as e:
                flash(f'Erreur: {str(e)}', 'danger')

    datasets = public_datasets_query().all()
    return render_template('econometric_model.html',
                         datasets=datasets,
                         result_html=result_html,
                         model_info=model_info)

@app.route('/download_dataset/<int:dataset_id>')
@login_required
def download_dataset(dataset_id):
    dataset = get_dataset_for_user(dataset_id)

    if not dataset.is_private and not current_user.can_download_data():
        flash('Vous devez avoir un abonnement Premium pour télécharger les données.', 'warning')
        return redirect(url_for('subscription'))

    # Si c'est un dataset R2 (clé commence par 'datasets/')
    if dataset.file_path and dataset.file_path.startswith('datasets/'):
        client = get_r2_client()
        if not client:
            flash('Erreur de connexion au stockage cloud.', 'danger')
            return redirect(url_for('datasets'))
        try:
            response = client.get_object(Bucket=R2_BUCKET_NAME, Key=dataset.file_path)
            file_data = response['Body'].read()
            return send_file(
                BytesIO(file_data),
                as_attachment=True,
                download_name=dataset.file_name or 'dataset.csv',
                mimetype='application/octet-stream'
            )
        except Exception as e:
            flash(f'Erreur lors du téléchargement: {str(e)}', 'danger')
            return redirect(url_for('datasets'))
    else:
        # Ancien dataset stocké localement
        return send_file(dataset.file_path, as_attachment=True)

@app.route('/delete_dataset/<int:dataset_id>', methods=['POST'])
@login_required
def delete_dataset(dataset_id):
    """Supprimer un dataset (admin uniquement)"""
    if not current_user.is_admin:
        flash('Seul l\'administrateur peut supprimer des données.', 'danger')
        return redirect(url_for('datasets'))
    
    dataset = get_dataset_for_user(dataset_id)
    if dataset.is_private:
        abort(404)          # les données privées ne se gèrent que par leur propriétaire (route dédiée)
    dataset_name = dataset.name
    
    # Supprimer le fichier sur R2
    if dataset.file_path and dataset.file_path.startswith('datasets/'):
        try:
            client = get_r2_client()
            if client:
                client.delete_object(Bucket=R2_BUCKET_NAME, Key=dataset.file_path)
                print(f"Fichier supprimé de R2: {dataset.file_path}", flush=True)
        except Exception as e:
            print(f"Erreur suppression R2: {e}", flush=True)
    # Sinon, supprimer le fichier local
    elif dataset.file_path and os.path.exists(dataset.file_path):
        try:
            os.remove(dataset.file_path)
        except:
            pass
    
    # Supprimer de la base
    db.session.delete(dataset)
    db.session.commit()
    
    flash(f'Le jeu de données "{dataset_name}" a été supprimé avec succès.', 'success')
    return redirect(url_for('datasets'))


# ==================== ROUTES PDF ====================
@app.route('/view_pdf/<int:course_id>')
@login_required
def view_pdf(course_id):
    """Visualiser un PDF en ligne"""
    course = Course.query.get_or_404(course_id)
    
    if not current_user.has_access(course.level):
        flash('Vous n\'avez pas accès à ce cours.', 'danger')
        return redirect(url_for('courses'))
    
    # Essayer R2
    if R2_ENDPOINT:
        url = get_pdf_url(course.file_name)
        if url:
            return redirect(url)
    
    # Local
    if not course.file_path or not os.path.exists(course.file_path):
        flash('Fichier non trouvé.', 'danger')
        return redirect(url_for('course_detail', course_id=course.id))
    
    return send_file(course.file_path, mimetype='application/pdf')

@app.route('/download_course_pdf/<int:course_id>')
@login_required
def download_course_pdf(course_id):
    """Télécharger un PDF"""
    course = Course.query.get_or_404(course_id)
    
    if not current_user.can_download_pdf():
        flash('Vous devez avoir un abonnement Premium pour télécharger les PDF.', 'warning')
        return redirect(url_for('subscription'))
    
    if not current_user.has_access(course.level):
        flash('Vous n\'avez pas accès à ce cours.', 'danger')
        return redirect(url_for('courses'))
    
    # Essayer R2
    if R2_ENDPOINT:
        client = get_r2_client()
        if client:
            try:
                response = client.get_object(Bucket=R2_BUCKET_NAME, Key=course.file_name)
                return send_file(
                    BytesIO(response['Body'].read()),
                    as_attachment=True,
                    download_name=course.file_name or 'cours.pdf',
                    mimetype='application/pdf'
                )
            except ClientError as e:
                print(f"Erreur R2: {e}", flush=True)
    
    # Local
    if not course.file_path or not os.path.exists(course.file_path):
        flash('Fichier non trouvé.', 'danger')
        return redirect(url_for('course_detail', course_id=course.id))
    
    return send_file(course.file_path, as_attachment=True, download_name=course.file_name or 'cours.pdf')

# ==================== ROUTES DE PAIEMENT ====================
@app.route('/subscription')
@login_required
def subscription():
    plans = SUBSCRIPTION_PLANS
    return render_template('subscription.html', plans=plans, current_user=current_user)

@app.route('/payment_callback')
@login_required
def payment_callback():
    plan = request.args.get('plan', 'premium')
    
    if plan in SUBSCRIPTION_PLANS and plan != 'free':
        current_user.subscription_level = plan
        current_user.is_subscription_active = True
        current_user.subscription_expires_at = datetime.utcnow() + timedelta(days=30)
        current_user.reminder_sent = False
        db.session.commit()
        
        flash(f'Paiement réussi ! Bienvenue sur le plan {SUBSCRIPTION_PLANS[plan]["name"]} ', 'success')
    else:
        flash('Erreur lors du traitement du paiement.', 'danger')
    
    return redirect(url_for('dashboard'))

@app.route('/payment_cancel')
@login_required
def payment_cancel():
    flash('Paiement annulé. Vous pouvez réessayer quand vous voulez.', 'warning')
    return redirect(url_for('subscription'))

@app.route('/cancel_subscription', methods=['POST'])
@login_required
def cancel_subscription():
    current_user.subscription_level = 'free'
    current_user.is_subscription_active = False
    current_user.subscription_expires_at = None
    current_user.reminder_sent = False
    db.session.commit()
    
    flash('Votre abonnement a été annulé.', 'info')
    return redirect(url_for('dashboard'))

# ==================== ROUTES ADMIN ====================
@app.route('/admin/courses')
@login_required
def admin_courses():
    if not current_user.is_admin:
        flash('Accès réservé aux administrateurs.', 'danger')
        return redirect(url_for('dashboard'))
    
    courses = Course.query.all()
    return render_template('admin_courses.html', courses=courses)

@app.route('/admin/add_course', methods=['POST'])
@login_required
def add_course():
    if not current_user.can_upload_course():
        flash('Seul l\'administrateur peut ajouter des cours.', 'danger')
        return redirect(url_for('dashboard'))
    
    title = request.form.get('title')
    description = request.form.get('description')
    level = request.form.get('level')
    content = request.form.get('content')
    
    file = request.files.get('pdf_file')
    file_name = None
    file_path = None
    
    if file and file.filename:
        filename = secure_filename(file.filename)
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        new_filename = f"{timestamp}_{filename}"
        
        pdf_dir = '/app/data/pdfs'
        os.makedirs(pdf_dir, exist_ok=True)
        
        file_path = os.path.join(pdf_dir, new_filename)
        file.save(file_path)
        file_name = filename
    
    course = Course(
        title=title,
        description=description,
        level=level,
        content=content,
        file_name=file_name,
        file_path=file_path
    )
    db.session.add(course)
    db.session.commit()
    
    flash('Cours ajouté avec succès !', 'success')
    return redirect(url_for('admin_courses'))

@app.route('/admin/edit_course/<int:course_id>', methods=['GET', 'POST'])
@login_required
def edit_course(course_id):
    """Modifier un cours existant (admin uniquement)"""
    if not current_user.is_admin:
        flash('Accès réservé aux administrateurs.', 'danger')
        return redirect(url_for('dashboard'))
    
    course = Course.query.get_or_404(course_id)
    
    if request.method == 'POST':
        # Récupérer les données du formulaire
        course.title = request.form.get('title', '').strip()
        course.description = request.form.get('description', '').strip()
        course.level = request.form.get('level', '').strip()
        course.content = request.form.get('content', '').strip()
        
        # Validation
        if not course.title:
            flash('Le titre est obligatoire.', 'danger')
            return redirect(url_for('edit_course', course_id=course.id))
        
        # Gestion du fichier PDF (remplacement optionnel)
        file = request.files.get('pdf_file')
        if file and file.filename:
            filename = secure_filename(file.filename)
            timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
            new_filename = f"{timestamp}_{filename}"
            
            pdf_dir = '/app/data/pdfs'
            os.makedirs(pdf_dir, exist_ok=True)
            
            file_path = os.path.join(pdf_dir, new_filename)
            file.save(file_path)
            
            # Supprimer l'ancien PDF si existe
            if course.file_path and os.path.exists(course.file_path):
                try:
                    os.remove(course.file_path)
                except:
                    pass
            
            course.file_name = filename
            course.file_path = file_path
        
        db.session.commit()
        flash(f'Le cours "{course.title}" a été modifié avec succès !', 'success')
        return redirect(url_for('admin_courses'))
    
    # GET : afficher le formulaire d'édition
    return render_template('admin_edit_course.html', course=course)


@app.route('/admin/delete_course/<int:course_id>', methods=['POST'])
@login_required
def delete_course(course_id):
    if not current_user.is_admin:
        flash('Accès réservé aux administrateurs.', 'danger')
        return redirect(url_for('dashboard'))
    
    course = Course.query.get_or_404(course_id)
    
    if course.file_path and os.path.exists(course.file_path):
        os.remove(course.file_path)
    
    db.session.delete(course)
    db.session.commit()
    
    flash('Cours supprimé avec succès.', 'success')
    return redirect(url_for('admin_courses'))

# ==================== ROUTES ADMIN UTILISATEURS ====================
@app.route('/admin/users')
@login_required
def admin_users():
    if not current_user.is_admin:
        flash('Accès réservé aux administrateurs.', 'danger')
        return redirect(url_for('dashboard'))
    
    users = User.query.all()
    return render_template('admin_users.html', users=users)

@app.route('/admin/update_subscription/<int:user_id>', methods=['POST'])
@login_required
def update_subscription(user_id):
    if not current_user.is_admin:
        flash('Accès réservé aux administrateurs.', 'danger')
        return redirect(url_for('dashboard'))
    
    user = User.query.get_or_404(user_id)
    new_level = request.form.get('subscription_level')
    
    if new_level in ['free', 'standard', 'premium']:
        user.subscription_level = new_level
        if new_level != 'free':
            user.is_subscription_active = True
            user.subscription_expires_at = datetime.utcnow() + timedelta(days=30)
            user.reminder_sent = False
        else:
            user.is_subscription_active = False
            user.subscription_expires_at = None
            user.reminder_sent = False
        db.session.commit()
        flash(f'Abonnement de {user.username} mis à jour vers {SUBSCRIPTION_PLANS[new_level]["name"]}.', 'success')
    else:
        flash('Niveau d\'abonnement invalide.', 'danger')
    
    return redirect(url_for('admin_users'))

@app.route('/admin/delete_user/<int:user_id>', methods=['POST'])
@login_required
def delete_user(user_id):
    """Supprimer un utilisateur (sauf les admins)"""
    if not current_user.is_admin:
        flash('Accès réservé aux administrateurs.', 'danger')
        return redirect(url_for('dashboard'))
    
    # Empêcher la suppression de son propre compte
    if user_id == current_user.id:
        flash('Vous ne pouvez pas supprimer votre propre compte.', 'warning')
        return redirect(url_for('admin_users'))
    
    user = User.query.get_or_404(user_id)
    
    # Empêcher la suppression d'un autre admin
    if user.is_admin:
        flash('Impossible de supprimer un administrateur.', 'danger')
        return redirect(url_for('admin_users'))
    
    username = user.username
    try:
        for ds_ in Dataset.query.filter(Dataset.is_private.is_(True), Dataset.uploaded_by == user.id).all():
            purge_private_dataset(ds_)
    except Exception as e:
        print(f'Purge des données privées: {e}', flush=True)
        db.session.rollback()
    db.session.delete(user)
    db.session.commit()
    
    flash(f'L\'utilisateur {username} a été supprimé avec succès.', 'success')
    return redirect(url_for('admin_users'))

@app.route('/admin/toggle_admin/<int:user_id>', methods=['POST'])
@login_required
def toggle_admin(user_id):
    if not current_user.is_admin:
        flash('Accès réservé aux administrateurs.', 'danger')
        return redirect(url_for('dashboard'))
    
    if user_id == current_user.id:
        flash('Vous ne pouvez pas modifier vos propres droits admin.', 'warning')
        return redirect(url_for('admin_users'))
    
    user = User.query.get_or_404(user_id)
    if user.is_admin and (user.username == 'admin' or (user.email or '').lower() == ADMIN_EMAIL):
        flash("Les droits du compte administrateur principal du site ne peuvent pas être retirés.", 'warning')
        return redirect(url_for('admin_users'))
    user.is_admin = not user.is_admin
    db.session.commit()
    
    status = 'donné' if user.is_admin else 'retiré'
    flash(f'Droits admin {status} à {user.username}.', 'success')
    return redirect(url_for('admin_users'))

# ==================== ROUTES MODÈLES ====================

@app.route('/models')
@login_required
def models_list():
    """Page de sélection des modèles (assistant : données, variables, recommandations)"""
    if not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium pour accéder aux modèles.', 'warning')
        return redirect(url_for('subscription'))
    
    cleanup_expired_private()
    return render_template('models_list.html', datasets=public_datasets_query().all(), my_datasets=user_private_datasets(),
                           preselect=request.args.get('dataset', type=int), ttl_hours=PRIVATE_TTL_HOURS, max_mb=PRIVATE_MAX_MB)


@app.route('/models/upload_private', methods=['POST'])
@login_required
def models_upload_private():
    """Import d'un jeu de données personnel : visible de son seul propriétaire, supprimé après le téléchargement du rapport."""
    if not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium pour importer vos données.', 'warning')
        return redirect(url_for('subscription'))
    f = request.files.get('file')
    if not f or f.filename == '':
        flash('Aucun fichier sélectionné.', 'danger')
        return redirect(url_for('models_list'))
    if not allowed_file(f.filename):
        flash('Format non supporté. Utilisez CSV, Excel (xlsx, xls) ou Stata (dta).', 'danger')
        return redirect(url_for('models_list'))
    filename = secure_filename(f.filename)
    stamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    local_dir = '/tmp/uploads'
    os.makedirs(local_dir, exist_ok=True)
    local_path = os.path.join(local_dir, f"{current_user.id}_{stamp}_{filename}")
    f.save(local_path)
    try:
        if os.path.getsize(local_path) > PRIVATE_MAX_MB * 1024 * 1024:
            flash(f'Fichier trop volumineux (maximum {PRIVATE_MAX_MB} Mo).', 'danger')
            return redirect(url_for('models_list'))
        try:
            df = read_data_file(local_path)
            if df is None or len(df) == 0 or df.shape[1] < 1:
                raise ValueError('le fichier ne contient aucune donnée.')
        except Exception as e:
            flash(f'Fichier illisible : {e}', 'danger')
            return redirect(url_for('models_list'))
        key = f"datasets/private/{current_user.id}/{stamp}_{filename}"
        if not upload_file_to_r2(local_path, key):
            flash("Erreur d'envoi vers le stockage sécurisé. Réessayez dans un instant.", 'danger')
            return redirect(url_for('models_list'))
        ds = Dataset(name=request.form.get('name') or filename, description='Données personnelles (privées)', file_path=key,
                     file_name=filename, uploaded_by=current_user.id, is_private=True)
        db.session.add(ds)
        db.session.commit()
        flash(f'« {filename} » importé : {len(df)} lignes, {df.shape[1]} colonnes. Ces données ne sont visibles que par vous.', 'success')
        return redirect(url_for('models_list', dataset=ds.id))
    finally:
        try:
            os.remove(local_path)
        except Exception:
            pass


@app.route('/models/delete_private/<int:dataset_id>', methods=['POST'])
@login_required
def models_delete_private(dataset_id):
    ds = get_dataset_for_user(dataset_id)
    if not ds.is_private:
        abort(404)
    purge_private_dataset(ds)
    flash('Vos données ont été supprimées définitivement.', 'success')
    return redirect(url_for('models_list'))


def _structure_guess(time_col, entity_col):
    if time_col and entity_col:
        return 'panel'
    if time_col:
        return 'time_series'
    return 'cross_section'


def _models_load_df(dataset_id):
    dataset = get_dataset_for_user(dataset_id)
    df = read_dataset_file(dataset)
    if df is None or len(df) == 0:
        raise ValueError("Le jeu de données est vide ou illisible.")
    df.columns = [str(c).strip() for c in df.columns]
    df = clean_imported_dataframe(df)
    return dataset, df


@app.route('/models/api/columns/<int:dataset_id>')
@login_required
def models_api_columns(dataset_id):
    """Profil des colonnes d'un jeu de données (types détectés, structure probable)"""
    if not current_user.can_access_models():
        return jsonify({'error': 'Abonnement Premium requis.'}), 403
    try:
        dataset, df = _models_load_df(dataset_id)
        prof = profile_columns(df)
        det = detect_structure_columns(df, prof)
        preview = df.head(5).astype(object).where(df.head(5).notna(), '').astype(str).values.tolist()
        return jsonify({
            'name': dataset.name, 'n_rows': int(len(df)), 'n_cols': int(df.shape[1]),
            'columns': prof, 'suggest': det, 'preview_columns': list(df.columns), 'preview': preview,
        })
    except HTTPException:
        raise
    except Exception as e:
        print(f"Erreur profil colonnes: {e}", flush=True)
        return jsonify({'error': str(e)}), 400


@app.route('/models/api/recommend', methods=['POST'])
@login_required
def models_api_recommend():
    """Analyse les données et propose automatiquement les modèles adaptés"""
    if not current_user.can_access_models():
        return jsonify({'error': 'Abonnement Premium requis.'}), 403
    data = request.get_json(silent=True) or {}
    try:
        dataset, df = _models_load_df(int(data.get('dataset_id')))
        target = data.get('target')
        features = [f for f in (data.get('features') or []) if f]
        time_col = data.get('time_col') or None
        entity_col = data.get('entity_col') or None
        if not target:
            return jsonify({'error': 'Choisissez la variable cible.'}), 400
        df, prep = preprocess_dataframe(df, target, features, time_col, entity_col, _structure_guess(time_col, entity_col))
        ctx = analyze_problem(df, target, features, time_col, entity_col)
        recs = recommend(ctx)
        return jsonify({
            'preprocess': prep,
            'diagnostics': ctx['diagnostics'], 'notes': ctx.get('notes', []),
            'structure': ctx['structure'], 'target_kind': ctx['target_kind'],
            'recommendations': recs, 'family_order': FAMILY_ORDER, 'family_labels': FAMILY_LABELS,
            'time_col': ctx.get('time_col'), 'entity_col': ctx.get('entity_col'),
        })
    except HTTPException:
        raise
    except Exception as e:
        print(f"Erreur recommandation: {e}", flush=True)
        traceback.print_exc()
        return jsonify({'error': str(e)}), 400


# ----------------------------------------------------------------------------
# Analyse en arrière-plan (évite les requêtes qui tournent sans fin / coupées par le proxy)
# ----------------------------------------------------------------------------
import threading as _threading
from types import SimpleNamespace as _NS
from concurrent.futures import ThreadPoolExecutor as _TPE, TimeoutError as _FTimeout

import pickle as _pickle
import fcntl as _fcntl
_JOBS_DIR = os.environ.get('JOBS_DIR', '/tmp/dataecon_jobs')
_SLOTS_DIR = os.environ.get('SLOTS_DIR', '/tmp/dataecon_slots')
ANALYSIS_SLOTS = max(1, int(os.environ.get('ANALYSIS_SLOTS', 2)))   # analyses lourdes simultanées (tous processus confondus)
os.makedirs(_JOBS_DIR, exist_ok=True)
os.makedirs(_SLOTS_DIR, exist_ok=True)
_JOBS_LOCK = _threading.Lock()


def _job_path(job_id):
    return os.path.join(_JOBS_DIR, ''.join(ch for ch in str(job_id) if ch.isalnum()) + '.job')


def _job_save(job):
    path = _job_path(job['id'])
    tmp = path + '.tmp%d' % os.getpid()
    with open(tmp, 'wb') as fh:
        _pickle.dump(job, fh, protocol=4)
    os.replace(tmp, path)


def _job_load(job_id):
    try:
        with open(_job_path(job_id), 'rb') as fh:
            return _pickle.load(fh)
    except Exception:
        return None


class _JobStore:
    """Registre des analyses : partagé par tous les processus gunicorn via des fichiers."""
    def get(self, job_id, default=None):
        j = _job_load(job_id)
        return default if j is None else j

    def __setitem__(self, job_id, job):
        _job_save(job)


_JOBS = _JobStore()


class _heavy_slot:
    """Réserve l'un des ANALYSIS_SLOTS emplacements de calcul (verrous fichiers, valables entre processus)."""
    def __init__(self, job=None):
        self.job = job
        self.fh = None

    def __enter__(self):
        while True:
            for i in range(ANALYSIS_SLOTS):
                fh = open(os.path.join(_SLOTS_DIR, 'slot%d.lock' % i), 'w')
                try:
                    _fcntl.flock(fh, _fcntl.LOCK_EX | _fcntl.LOCK_NB)
                    self.fh = fh
                    return self
                except OSError:
                    fh.close()
            if self.job is not None and self.job.get('status') == 'queued':
                _job_update(self.job, message="En file d'attente : toutes les places de calcul sont occupées, votre analyse démarrera dans un instant...")
            _time.sleep(2)

    def __exit__(self, *a):
        try:
            _fcntl.flock(self.fh, _fcntl.LOCK_UN)
            self.fh.close()
        except Exception:
            pass
        return False


JOB_TOTAL_BUDGET = 900                 # secondes : durée maximale d'une analyse complète
JOB_MODEL_TIMEOUT = 240                # secondes : durée maximale pour un modèle
JOB_ROBUST_TIMEOUT = 120               # secondes : durée maximale pour les tests de robustesse d'un modèle


def _call_with_timeout(fn, seconds):
    """Exécute fn() ; abandonne l'attente après `seconds` (lève TimeoutError)."""
    ex = _TPE(max_workers=1)
    fut = ex.submit(fn)
    try:
        return fut.result(timeout=seconds)
    except _FTimeout:
        raise TimeoutError()
    finally:
        ex.shutdown(wait=False)


def _jobs_cleanup():
    now = _time.time()
    try:
        for fn in os.listdir(_JOBS_DIR):
            fp = os.path.join(_JOBS_DIR, fn)
            if now - os.path.getmtime(fp) > 3600:
                os.remove(fp)
    except Exception:
        pass


def _job_update(job, **kw):
    with _JOBS_LOCK:
        job.update(kw)
        try:
            _job_save(job)
        except Exception:
            pass


def _analysis_worker(job, P):
    """Exécute toute l'analyse (hors requête HTTP) et stocke le résultat dans le job."""
    with _heavy_slot(job):
        try:
            t_start = _time.time()
            _job_update(job, status='running', message="Préparation des données...", started=t_start)
            df_raw, target, features = P['df_raw'], P['target'], P['features']
            time_col, entity_col, steps = P['time_col'], P['entity_col'], P['steps']
            df, prep = preprocess_dataframe(df_raw, target, features, time_col, entity_col, _structure_guess(time_col, entity_col))
            ctx = analyze_problem(df, target, features, time_col, entity_col)
            recs = recommend(ctx)
            by_id = {r['id']: r for r in recs}
            ds = P['dataset']
            _job_update(job, message="Statistiques descriptives et diagnostics...")
            try:
                data_report = _call_with_timeout(lambda: build_data_report(
                    df_raw, target, ctx['features'], ctx, ctx.get('time_col'), ctx.get('entity_col'),
                    ds.name, P['report_context'], P['report_problem'], P['report_title']), 300)
            except Exception:
                traceback.print_exc()
                data_report = {'sections': [], 'context': P['report_context'], 'problem': P['report_problem']}

            todo = [m for m in P['model_ids'] if by_id.get(m) and by_id[m]['available']]
            _job_update(job, total=len(todo), done=0)
            results = []
            for k, mid in enumerate(todo):
                r = by_id[mid]
                _job_update(job, done=k, message=f"Estimation : {r.get('name', mid)} ({k + 1}/{len(todo)})")
                elapsed = _time.time() - t_start
                if elapsed > JOB_TOTAL_BUDGET:
                    results.append({'status': 'error', 'id': mid, 'name': r.get('name', mid),
                                    'error': "Modèle non exécuté : le temps total alloué à l'analyse est épuisé. Relancez-le seul.",
                                    'score': r['score'], 'level': r['level'], 'reasons': r['reasons'], 'family_label': r['family_label']})
                    continue
                try:
                    out = _call_with_timeout(lambda: run_model(mid, df, target, ctx['features'], ctx.get('time_col'), ctx.get('entity_col'), steps),
                                             min(JOB_MODEL_TIMEOUT, max(5, JOB_TOTAL_BUDGET - elapsed)))
                except TimeoutError:
                    out = {'status': 'error', 'id': mid, 'name': r.get('name', mid),
                           'error': f"Temps de calcul dépassé ({JOB_MODEL_TIMEOUT} s) : ce modèle est trop lourd pour ces données. "
                                    "Essayez-le seul, avec moins de variables ou moins de lignes."}
                if out.get('status') == 'ok':
                    if _time.time() - t_start < JOB_TOTAL_BUDGET * 0.7:
                        try:
                            out['robustness'] = _call_with_timeout(
                                lambda: run_robustness(mid, df, target, ctx['features'], ctx.get('time_col'), ctx.get('entity_col'), name=out.get('name')),
                                JOB_ROBUST_TIMEOUT)
                        except TimeoutError:
                            out['robustness'] = {'status': 'error', 'verdict': '', 'checks': [], 'tables': [], 'charts': [], 'text': [],
                                                 'error': "Tests de robustesse interrompus : temps de calcul dépassé pour ce modèle."}
                    else:
                        out['robustness'] = {'status': 'error', 'verdict': '', 'checks': [], 'tables': [], 'charts': [], 'text': [],
                                             'error': "Tests de robustesse omis : le temps de calcul alloué à l'analyse est épuisé. Relancez ce modèle seul."}
                out['score'] = r['score']
                out['level'] = r['level']
                out['reasons'] = r['reasons']
                out['family_label'] = r['family_label']
                results.append(out)
            if not results or not any(x.get('status') == 'ok' for x in results):
                if not results:
                    raise ValueError("Aucun des modèles choisis n'est applicable à ces données.")
            _job_update(job, done=len(todo), message="Rédaction du rapport...")
            try:
                secs = data_report['sections']
                pos = next((i for i, x in enumerate(secs) if x['id'] == 'descriptives'), 0) + 1
                secs.insert(pos, preprocess_section(prep))
            except Exception:
                traceback.print_exc()
            conclusion = build_conclusion(results, ctx, target)
            data_report['title'] = P['report_title'] or f"Analyse de {target}"
            data_report['conclusion'] = conclusion

            report_id = str(uuid.uuid4())
            report_dir = '/tmp/reports'
            os.makedirs(report_dir, exist_ok=True)
            has_report = False
            report_name = f'rapport_modeles_{datetime.now().strftime("%Y%m%d_%H%M%S")}'
            try:
                doc = create_generic_report(ds.name, target, ctx['features'], ctx, recs, results, ctx.get('time_col'), ctx.get('entity_col'), data_report=data_report)
                doc.save(os.path.join(report_dir, f"{report_id}.docx"))
                with open(os.path.join(report_dir, f"{report_id}.tex"), 'w', encoding='utf-8') as f:
                    f.write(create_generic_latex(ds.name, target, ctx['features'], ctx, recs, results, ctx.get('time_col'), ctx.get('entity_col'), data_report=data_report))
                try:
                    cfg_scripts = {'file': ds.file_name or 'donnees.csv', 'dataset_name': ds.name, 'target': target,
                                   'features': list(ctx['features']), 'time_col': ctx.get('time_col'), 'entity_col': ctx.get('entity_col'),
                                   'structure': ctx.get('structure', 'cross_section'), 'kind': ctx.get('target_kind', 'continuous'),
                                   'models': [r_['id'] for r_ in results if r_.get('status') == 'ok'], 'forecast_steps': steps,
                                   'cat_features': [c_ for c_ in ctx['features'] if c_ in df.columns and not pd.api.types.is_numeric_dtype(df[c_])]}
                    with open(os.path.join(report_dir, f"{report_id}.cfg.json"), 'w', encoding='utf-8') as f_:
                        json.dump(cfg_scripts, f_, ensure_ascii=False)
                except Exception:
                    traceback.print_exc()
                has_report = True
            except Exception as e:
                print(f"Erreur génération rapport: {e}", flush=True)
                traceback.print_exc()
            _job_update(job, status='done', message="Terminé", result={
                'results': results, 'ctx': ctx, 'dataset': ds, 'target': target, 'features': ctx['features'],
                'has_report': has_report, 'data_report': data_report, 'conclusion': conclusion,
                'report_id': report_id if has_report else None, 'report_name': report_name,
                'report_dataset_id': ds.id if getattr(ds, 'is_private', False) else None})
        except Exception as e:
            traceback.print_exc()
            _job_update(job, status='error', error=str(e) or e.__class__.__name__)


@app.route('/models/analyze', methods=['POST'])
@login_required
def models_analyze():
    """Lance l'analyse en arrière-plan puis affiche une page de suivi."""
    if not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium pour accéder aux modèles.', 'warning')
        return redirect(url_for('subscription'))
    try:
        dataset_id = int(request.form.get('dataset_id'))
        target = request.form.get('target_col', '').strip()
        features = [f.strip() for f in request.form.getlist('feature_cols') if f.strip()]
        time_col = request.form.get('time_col') or None
        entity_col = request.form.get('entity_col') or None
        model_ids = [m for m in request.form.getlist('models') if m][:12]
        try:
            steps = max(1, min(60, int(request.form.get('forecast_steps', 12))))
        except ValueError:
            steps = 12
        if not target or not model_ids:
            flash('Choisissez la variable cible et au moins un modèle.', 'danger')
            return redirect(url_for('models_list'))
        dataset, df_raw = _models_load_df(dataset_id)
        _jobs_cleanup()
        job_id = uuid.uuid4().hex
        job = {'id': job_id, 'user_id': current_user.id, 'status': 'queued', 'message': "En file d'attente...",
               'total': len(model_ids), 'done': 0, 'created': _time.time(), 'started': None, 'result': None, 'error': None}
        with _JOBS_LOCK:
            _JOBS[job_id] = job
        P = {'df_raw': df_raw, 'target': target, 'features': features, 'time_col': time_col, 'entity_col': entity_col,
             'steps': steps, 'model_ids': model_ids,
             'dataset': _NS(id=dataset.id, name=dataset.name, file_name=getattr(dataset, 'file_name', None),
                            is_private=bool(getattr(dataset, 'is_private', False))),
             'report_title': (request.form.get('report_title') or '').strip()[:160],
             'report_context': (request.form.get('report_context') or '').strip()[:2500],
             'report_problem': (request.form.get('report_problem') or '').strip()[:1500]}
        _threading.Thread(target=_analysis_worker, args=(job, P), daemon=True).start()
        return redirect(url_for('models_job_page', job_id=job_id))
    except HTTPException:
        raise
    except Exception as e:
        traceback.print_exc()
        flash(f"Erreur lors de l'analyse : {str(e)}", 'danger')
        return redirect(url_for('models_list'))


def _pls_worker(job, P):
    """Estimation PLS-SEM en arrière-plan + rapport Word."""
    from models.plssem import run_pls
    from models.report_word import build_pls_word
    with _heavy_slot(job):
        try:
            _job_update(job, status='running', message="Estimation du modèle PLS-SEM...", started=_time.time(), total=P['n_boot'], done=0)
            def prog(i, n):
                _job_update(job, done=i, message=f"Bootstrapping : {i} / {n} échantillons")
            res = _call_with_timeout(lambda: run_pls(P['df_raw'], P['spec'], n_boot=P['n_boot'], scheme=P['scheme'], progress=prog), 900)
            _job_update(job, message="Rédaction du rapport...", done=P['n_boot'])
            ds = P['dataset']
            report_id = str(uuid.uuid4())
            report_dir = '/tmp/reports'
            os.makedirs(report_dir, exist_ok=True)
            has_report = False
            report_name = f'rapport_plssem_{datetime.now().strftime("%Y%m%d_%H%M%S")}'
            try:
                doc = build_pls_word(ds.name, P['spec'], res, {'title': P['report_title'], 'context': P['report_context'], 'problem': P['report_problem'], 'scheme': P['scheme']})
                doc.save(os.path.join(report_dir, f"{report_id}.docx"))
                with open(os.path.join(report_dir, f"{report_id}.cfg.json"), 'w', encoding='utf-8') as f_:
                    json.dump({'file': ds.file_name or 'donnees.csv', 'dataset_name': ds.name, 'pls': P['spec'], 'n_boot': P['n_boot'], 'scheme': P['scheme']}, f_, ensure_ascii=False)
                has_report = True
            except Exception:
                traceback.print_exc()
            _job_update(job, status='done', message='Terminé', result={
                'kind': 'pls', 'res': res, 'spec': P['spec'], 'dataset': ds, 'has_report': has_report,
                'report_id': report_id if has_report else None, 'report_name': report_name,
                'report_dataset_id': ds.id if getattr(ds, 'is_private', False) else None})
        except Exception as e:
            traceback.print_exc()
            _job_update(job, status='error', error=str(e) or e.__class__.__name__)


@app.route('/models/analyze_pls', methods=['POST'])
@login_required
def models_analyze_pls():
    if not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium pour accéder aux modèles.', 'warning')
        return redirect(url_for('subscription'))
    try:
        dataset_id = int(request.form.get('dataset_id'))
        spec = json.loads(request.form.get('pls_spec') or '{}')
        n_boot = int(request.form.get('n_boot', 1000))
        n_boot = n_boot if n_boot in (0, 200, 500, 1000, 5000) else 1000
        scheme = request.form.get('scheme', 'path')
        scheme = scheme if scheme in ('path', 'factorial', 'centroid') else 'path'
        dataset, df_raw = _models_load_df(dataset_id)
        from models.plssem import validate_spec
        clean = {'constructs': [{'name': str(c.get('name', '')).strip()[:60], 'mode': 'B' if c.get('mode') == 'B' else 'A',
                                 'indicators': [str(i) for i in c.get('indicators', [])][:40]} for c in spec.get('constructs', [])][:20],
                 'paths': [[str(a), str(b)] for a, b in spec.get('paths', [])][:60]}
        validate_spec(df_raw, clean)
        _jobs_cleanup()
        job_id = uuid.uuid4().hex
        job = {'id': job_id, 'user_id': current_user.id, 'status': 'queued', 'message': "En file d'attente...", 'total': n_boot, 'done': 0,
               'created': _time.time(), 'started': None, 'result': None, 'error': None}
        with _JOBS_LOCK:
            _JOBS[job_id] = job
        P = {'df_raw': df_raw, 'spec': clean, 'n_boot': n_boot, 'scheme': scheme,
             'dataset': _NS(id=dataset.id, name=dataset.name, file_name=getattr(dataset, 'file_name', None), is_private=bool(getattr(dataset, 'is_private', False))),
             'report_title': '', 'report_context': '', 'report_problem': ''}
        _threading.Thread(target=_pls_worker, args=(job, P), daemon=True).start()
        return redirect(url_for('models_job_page', job_id=job_id))
    except HTTPException:
        raise
    except Exception as e:
        flash(f"Modèle PLS-SEM invalide : {e}", 'danger')
        return redirect(url_for('models_list'))


def _get_job_or_404(job_id):
    job = _JOBS.get(job_id)
    if job is None or job['user_id'] != current_user.id:
        abort(404)
    return job


@app.route('/healthz')
def healthz():
    try:
        db.session.execute(db.text('SELECT 1'))
        return jsonify({'status': 'ok'}), 200
    except Exception:
        return jsonify({'status': 'db_error'}), 503


@app.route('/models/job/<job_id>')
@login_required
def models_job_page(job_id):
    job = _get_job_or_404(job_id)
    if job['status'] == 'done':
        return redirect(url_for('models_job_result', job_id=job_id))
    return render_template('models_progress.html', job_id=job_id)


@app.route('/models/job/<job_id>/status')
@login_required
def models_job_status(job_id):
    job = _get_job_or_404(job_id)
    el = int(_time.time() - (job['started'] or job['created']))
    return jsonify({'status': job['status'], 'message': job['message'], 'done': job['done'], 'total': job['total'],
                    'elapsed': el, 'error': job['error'],
                    'result_url': url_for('models_job_result', job_id=job_id) if job['status'] == 'done' else None})


@app.route('/models/job/<job_id>/result')
@login_required
def models_job_result(job_id):
    job = _get_job_or_404(job_id)
    if job['status'] != 'done' or not job['result']:
        return redirect(url_for('models_job_page', job_id=job_id))
    R = job['result']
    if R.get('kind') == 'pls':
        if R.get('report_id'):
            session['report_id'] = R['report_id']
            session['report_dataset_id'] = R['report_dataset_id']
            session['report_name'] = R['report_name']
        return render_template('models_pls_results.html', res=R['res'], spec=R['spec'], dataset=R['dataset'], has_report=R['has_report'])
    if R.get('report_id'):
        session['report_id'] = R['report_id']
        session['report_dataset_id'] = R['report_dataset_id']
        session['report_name'] = R['report_name']
    return render_template('models_results.html', results=R['results'], ctx=R['ctx'], dataset=R['dataset'],
                           target=R['target'], features=R['features'], has_report=R['has_report'],
                           family_order=FAMILY_ORDER, data_report=R['data_report'], conclusion=R['conclusion'])


@app.route('/models/download_report')
@login_required
def download_report():
    """Télécharger le rapport Word"""
    if not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium.', 'warning')
        return redirect(url_for('subscription'))
    
    report_id = session.get('report_id')
    if not report_id:
        flash('Aucun rapport disponible. Lancez une analyse d\'abord.', 'warning')
        return redirect(url_for('models_list'))
    
    report_path = f'/tmp/reports/{report_id}.docx'
    if not os.path.exists(report_path):
        flash('Rapport introuvable. Veuillez relancer l\'analyse.', 'warning')
        return redirect(url_for('models_list'))
    
    report_name = session.get('report_name', 'rapport')
    with open(report_path, 'rb') as fh:
        payload = BytesIO(fh.read())
    # Confidentialité : le rapport Word est le téléchargement final. Les données privées et tous les fichiers
    # temporaires de l'analyse sont supprimés du système dès que le rapport est remis à l'utilisateur.
    try:
        ds_id = session.pop('report_dataset_id', None)
        if ds_id:
            ds = db.session.get(Dataset, int(ds_id))
            if ds is not None and ds.is_private and ds.uploaded_by == current_user.id:
                purge_private_dataset(ds)
                flash('Vos données ont été supprimées définitivement de la plateforme après le téléchargement du rapport.', 'info')
        purge_report_files(report_id)
        session.pop('report_id', None)
    except Exception as e:
        print(f"Purge après rapport: {e}", flush=True)
        db.session.rollback()
    return send_file(
        payload,
        as_attachment=True,
        download_name=f'{report_name}.docx',
        mimetype='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )


@app.route('/models/download_latex')
@login_required
def download_latex():
    """Télécharger le rapport LaTeX"""
    if not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium.', 'warning')
        return redirect(url_for('subscription'))
    
    report_id = session.get('report_id')
    if not report_id:
        flash('Aucun rapport disponible. Lancez une analyse d\'abord.', 'warning')
        return redirect(url_for('models_list'))
    
    latex_path = f'/tmp/reports/{report_id}.tex'
    if not os.path.exists(latex_path):
        flash('Rapport LaTeX introuvable. Veuillez relancer l\'analyse.', 'warning')
        return redirect(url_for('models_list'))
    
    report_name = session.get('report_name', 'rapport')
    return send_file(
        latex_path,
        as_attachment=True,
        download_name=f'{report_name}.tex',
        mimetype='application/x-tex'
    )

@app.route('/models/download_script/<kind>')
@login_required
def download_script(kind):
    """Télécharger le script reproductible de l'analyse (Python, notebook, R, Stata, SQL)"""
    from models.scripts import BUILDERS
    if not current_user.can_access_models():
        flash('Vous devez avoir un abonnement Premium.', 'warning')
        return redirect(url_for('subscription'))
    report_id = session.get('report_id')
    if kind not in BUILDERS or not report_id:
        flash("Aucune analyse disponible. Lancez une analyse d'abord.", 'warning')
        return redirect(url_for('models_list'))
    path = f'/tmp/reports/{report_id}.cfg.json'
    if not os.path.exists(path):
        flash("Script introuvable. Veuillez relancer l'analyse.", 'warning')
        return redirect(url_for('models_list'))
    with open(path, encoding='utf-8') as f:
        cfg = json.load(f)
    build, mime, ext = BUILDERS[kind]
    if cfg.get('pls'):
        from models.scripts_pls import PLS_BUILDERS
        if kind not in PLS_BUILDERS:
            flash("Pour un modèle PLS-SEM, les scripts disponibles sont R (seminr) et Python (plspm).", 'warning')
            return redirect(url_for('models_list'))
        build, mime, ext = PLS_BUILDERS[kind]
    try:
        content = build(cfg)
    except Exception as e:
        traceback.print_exc()
        flash(f"Impossible de générer le script : {e}", 'danger')
        return redirect(url_for('models_list'))
    from flask import Response
    name = session.get('report_name', 'analyse').replace('rapport_modeles', 'analyse')
    return Response(content.encode('utf-8-sig' if ext == 'do' else 'utf-8'), mimetype=mime,
                    headers={'Content-Disposition': f'attachment; filename="{name}.{ext}"'})


@app.route('/generate_chart/<int:dataset_id>/<chart_type>')
@login_required
def generate_chart(dataset_id, chart_type):
    """Générer un graphique pour un dataset"""
    if not current_user.can_access_data():
        flash('Vous devez avoir un abonnement Premium pour accéder aux données.', 'warning')
        return redirect(url_for('subscription'))
    
    dataset = get_dataset_for_user(dataset_id)
    
    try:
        df = read_dataset_file(dataset)
        
        # Sélectionner les colonnes numériques
        numeric_cols = df.select_dtypes(include=['float64', 'int64']).columns.tolist()
        
        if not numeric_cols:
            flash('Aucune colonne numérique disponible pour les graphiques.', 'warning')
            return redirect(url_for('analytics'))
        
        plt.figure(figsize=(12, 8))
        
        if chart_type == 'histogram':
            # Histogramme de la première colonne numérique
            col = numeric_cols[0]
            plt.hist(df[col].dropna(), bins=30, edgecolor='black', alpha=0.7)
            plt.title(f'Histogramme de {col}')
            plt.xlabel(col)
            plt.ylabel('Fréquence')
            
        elif chart_type == 'boxplot':
            # Boîte à moustaches
            df[numeric_cols[:5]].boxplot()
            plt.title('Boîtes à moustaches')
            plt.xticks(rotation=45)
            
        elif chart_type == 'scatter':
            # Nuage de points (2 premières colonnes)
            if len(numeric_cols) >= 2:
                plt.scatter(df[numeric_cols[0]], df[numeric_cols[1]], alpha=0.5)
                plt.xlabel(numeric_cols[0])
                plt.ylabel(numeric_cols[1])
                plt.title(f'Nuage de points : {numeric_cols[0]} vs {numeric_cols[1]}')
            else:
                flash('Besoin d\'au moins 2 colonnes numériques pour un nuage de points.', 'warning')
                return redirect(url_for('analytics'))
                
        elif chart_type == 'correlation':
            # Matrice de corrélation
            if len(numeric_cols) >= 2:
                sns.heatmap(df[numeric_cols].corr(), annot=True, cmap='coolwarm', center=0)
                plt.title('Matrice de corrélation')
            else:
                flash('Besoin d\'au moins 2 colonnes numériques pour la corrélation.', 'warning')
                return redirect(url_for('analytics'))
        
        # Sauvegarder le graphique
        img_buffer = BytesIO()
        plt.savefig(img_buffer, format='png', dpi=150, bbox_inches='tight')
        plt.close()
        img_buffer.seek(0)
        
        plot_data = base64.b64encode(img_buffer.read()).decode('utf-8')
        plot_url = f'data:image/png;base64,{plot_data}'
        
        return render_template('chart_view.html', plot_url=plot_url, chart_type=chart_type, dataset=dataset)
        
    except Exception as e:
        flash(f'Erreur lors de la génération du graphique : {str(e)}', 'danger')
        return redirect(url_for('analytics'))

# ==================== INITIALISATION ====================
# ==================== EXAMENS ET CERTIFICATS ====================
from certification import init_certification
ExamAttempt, Certificate = init_certification(app, db, User, notify=brevo_send_email)

from enterprise import init_enterprise, SECTEURS as ENT_SECTEURS, TAILLES as ENT_TAILLES, OBJECTIFS as ENT_OBJECTIFS
from pro import init_pro
ENT_MODELS = init_enterprise(app, db, User, Course=Course, notify=brevo_send_email)
init_pro(app, notify=brevo_send_email)
SecurityEvent = init_security(app, db)
from atelier import init_atelier
AtelierCode = init_atelier(app, db)
from sur_mesure import init_sur_mesure
FormationDemande = init_sur_mesure(app, db, User, notify=brevo_send_email, admin_email=ADMIN_EMAIL)
from i18n import init_i18n
init_i18n(app)
from contract import init_contract
init_contract(app, ENT_MODELS['Organization'])
from admin_dash import init_admin_dash
init_admin_dash(app, db, User, DemandePaiement, Candidature, Certificate, ENT_MODELS)


def init_db():
    with app.app_context():
        db.create_all()
        app.config['migrer_paiement_certificat']()
        app.config['migrer_entreprise']()
        # Migration automatique : ajouter les nouvelles colonnes si elles n'existent pas
        from sqlalchemy import text
        try:
            db.session.execute(text('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS reset_code VARCHAR(5)'))
            db.session.execute(text('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS reset_code_expires TIMESTAMP'))
            db.session.execute(text('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS profile_picture VARCHAR(200)'))
            db.session.execute(text('ALTER TABLE dataset ADD COLUMN IF NOT EXISTS is_private BOOLEAN DEFAULT FALSE'))
            for _ix in ('CREATE INDEX IF NOT EXISTS ix_dataset_uploaded_by ON dataset (uploaded_by)',
                        'CREATE INDEX IF NOT EXISTS ix_progress_user_id ON progress (user_id)',
                        'CREATE INDEX IF NOT EXISTS ix_progress_course_id ON progress (course_id)',
                        'CREATE INDEX IF NOT EXISTS ix_paiement_user_id ON demandes_paiement (user_id)'):
                try:
                    db.session.execute(text(_ix))
                    db.session.commit()
                except Exception:
                    db.session.rollback()
            db.session.commit()
            print("Migration des colonnes reset_code réussie", flush=True)
        except Exception as e:
            print(f"Colonnes reset_code déjà présentes ou erreur: {e}", flush=True)
            db.session.rollback()
        
        admin = User.query.filter_by(username='admin').first()
        if not admin:
            admin = User(
                username='admin',
                email=ADMIN_EMAIL,
                first_name='Administrateur',
                last_name='du site',
                is_admin=True,
                email_confirmed=True,
                email_confirmed_at=datetime.utcnow(),
                subscription_level='free',
                is_subscription_active=False
            )
            admin.set_password('admin123')
            db.session.add(admin)
            db.session.commit()
            print("Admin créé avec succès !")
        elif (admin.email or '').lower() != ADMIN_EMAIL:
            # synchronise l'adresse de l'administrateur avec ADMIN_EMAIL (sans toucher au mot de passe)
            autre = User.query.filter(db.func.lower(User.email) == ADMIN_EMAIL, User.id != admin.id).first()
            if autre:
                print("ADMIN_EMAIL déjà utilisé par un autre compte : adresse de l'admin inchangée", flush=True)
            else:
                admin.email = ADMIN_EMAIL
                admin.email_confirmed = True
                db.session.commit()
                print("Adresse de l'administrateur mise à jour", flush=True)

        # Le compte « admin » reste administrateur du site et s'affiche sous ce nom
        if admin:
            changed = False
            if not admin.is_admin:
                admin.is_admin = True
                changed = True
            if 'admin' in (admin.first_name or '').lower() and (admin.first_name, admin.last_name) != ('Administrateur', 'du site'):
                admin.first_name, admin.last_name = 'Administrateur', 'du site'
                changed = True
            if changed:
                db.session.commit()

        # Propriétaire du site : tout compte confirmé portant l'adresse ADMIN_EMAIL (ou listé dans la variable
        # ADMIN_EXTRA_EMAILS, séparée par des virgules) est administrateur, quel que soit son nom d'utilisateur.
        try:
            _adresses = {ADMIN_EMAIL} | {e.strip().lower() for e in (os.environ.get('ADMIN_EXTRA_EMAILS') or '').split(',') if e.strip()}
            _promus = 0
            for _u in User.query.filter(db.func.lower(User.email).in_(_adresses)).all():
                if _u.email_confirmed and not _u.is_admin:
                    _u.is_admin = True
                    _promus += 1
                    print("Droits administrateur rétablis pour le compte : %s" % _u.username, flush=True)
            if _promus:
                db.session.commit()
        except Exception as _e:
            db.session.rollback()
            print("Rétablissement des droits administrateur impossible : %s" % _e, flush=True)

        existing_courses = db.session.execute(db.select(Course)).scalars().all()
        
        if len(existing_courses) == 0:
            print("Ajout des cours par défaut...")
            courses_data = [
                {
                    'title': "Introduction à l'Économétrie",
                    'description': "Les fondements de l'économétrie : régression linéaire, hypothèses, interprétation.",
                    'level': 'Débutant',
                    'content': '<h2>Introduction à l\'Économétrie</h2><p>Les fondamentaux de l\'économétrie.</p>'
                },
                {
                    'title': 'Régression Linéaire Avancée',
                    'description': "Modèles avec plusieurs variables, tests d'hypothèses.",
                    'level': 'Intermédiaire',
                    'content': '<h2>Régression Linéaire Avancée</h2><p>Modèles multi-variables.</p>'
                },
                {
                    'title': 'Séries Temporelles',
                    'description': 'ARIMA, stationnarité, prévisions.',
                    'level': 'Avancé',
                    'content': '<h2>Séries Temporelles</h2><p>ARIMA et prévisions.</p>'
                }
            ]

            for c in courses_data:
                course = Course(**c)
                db.session.add(course)
            
            db.session.commit()
            print("Cours ajoutés avec succès !")
        else:
            print(f"{len(existing_courses)} cours existent déjà.")

# ==================== PLANIFICATEUR DE TÂCHES ====================
def _acquire_singleton(name):
    """Vrai pour un seul processus à la fois (verrou fichier conservé pendant toute la vie du processus)."""
    try:
        fh = open('/tmp/dataecon_%s.lock' % name, 'w')
        _fcntl.flock(fh, _fcntl.LOCK_EX | _fcntl.LOCK_NB)
        globals()['_singleton_' + name] = fh
        return True
    except Exception:
        return False


try:
    if not _acquire_singleton('scheduler'):
        raise RuntimeError('planificateur déjà actif dans un autre processus')
    scheduler = BackgroundScheduler()
    scheduler.add_job(func=check_subscription_reminders, trigger="interval", hours=24, id='reminder_job')
    scheduler.add_job(func=downgrade_expired_subscriptions, trigger="interval", hours=24, id='downgrade_job')
    scheduler.start()
    print("Scheduler démarré", flush=True)
except Exception as e:
    print(f"Planificateur non démarré dans ce processus : {e}", flush=True)

# Afficher le port que Render a attribué
print(f"PORT = {os.environ.get('PORT', 'non défini')}", flush=True)

# ==================== INITIALISATION AU CHARGEMENT (pour Gunicorn) ====================
print("Démarrage de l'application...", flush=True)
try:
    _init_lock = open('/tmp/dataecon_init.lock', 'w')
    _fcntl.flock(_init_lock, _fcntl.LOCK_EX)      # un seul processus initialise la base à la fois
    with app.app_context():
        print("Connexion à la base de données...", flush=True)
        init_db()
        print("Base de données initialisée avec succès !", flush=True)
    _fcntl.flock(_init_lock, _fcntl.LOCK_UN)
except Exception as e:
    import traceback
    print(f"ERREUR INITIALISATION BD: {e}", flush=True)
    traceback.print_exc()

# ==================== FORCER L'ENREGISTREMENT DES ROUTES ====================
# S'assurer que toutes les routes sont bien enregistrées
print(f"Routes enregistrées: {len(list(app.url_map.iter_rules()))} routes", flush=True)
for rule in app.url_map.iter_rules():
    print(f"   - {rule.rule}", flush=True)

# ==================== POINT D'ENTRÉE GUNICORN ====================
# Gunicorn appellera cette fonction automatiquement au démarrage
def create_app():
    """Point d'entrée pour Gunicorn"""
    return app

# Alias pour Gunicorn (wsgi:application)
application = app

# ==================== FORMATION PRATIQUE ====================
@app.route('/formations')
def formations():
    """Catalogue des cours interactifs (Python, R, SQL, Tableau) + bac à sable"""
    import json as _json
    outils = [
        ('python', 'Python', 'pandas, NumPy, matplotlib, scikit-learn', 'Analysez des données économiques ivoiriennes avec le langage le plus utilisé en data science.'),
        ('r', 'R', 'base R, statistiques, régression', 'Le langage des statisticiens : manipulez, résumez et modélisez des données.'),
        ('sql', 'SQL', 'SELECT, jointures, fenêtres', 'Interrogez des bases de ventes avec de vraies requêtes exécutées dans votre navigateur.'),
        ('tableau', 'Tableau', 'visualisation, tableaux de bord', 'Apprenez à choisir le bon graphique et à raconter une histoire avec les données.'),
        ('powerbi', 'Power BI', 'Power Query, modèle en étoile, DAX, rapports, publication', 'Construisez des rapports interactifs : transformez vos données, modélisez, écrivez des mesures DAX et publiez vos tableaux de bord.'),
        ('excel', 'Excel', 'formules, tableaux croisés, graphiques, Power Query, VBA', 'Maîtrisez Excel du débutant au VBA : un vrai tableur dans votre navigateur, des exercices corrigés automatiquement et des macros à écrire et exécuter.'),
        ('smartpls', 'SmartPLS', 'PLS-SEM, mesure, bootstrapping, médiation', 'Modélisez des équations structurelles : validez vos échelles de mesure, testez vos hypothèses et interprétez vos résultats.'),
    ]
    niveaux = [('debutant', 'Débutant'), ('intermediaire', 'Intermédiaire'), ('avance', 'Avancé')]
    catalogue = []
    for code, nom, libs, desc in outils:
        lignes = []
        total = 0
        for ncode, nnom in niveaux:
            chemin = os.path.join(os.path.dirname(__file__), 'data', 'lessons', f'{code}_{ncode}.json')
            nb = 0
            titre = ''
            if os.path.exists(chemin):
                try:
                    with open(chemin, 'r', encoding='utf-8') as f:
                        d = _json.load(f)
                    nb = len(d.get('concepts', []))
                    titre = d.get('titre', '')
                except Exception:
                    nb = 0
            total += nb
            lignes.append({'code': ncode, 'nom': nnom, 'nb': nb, 'titre': titre})
        catalogue.append({'code': code, 'nom': nom, 'libs': libs, 'desc': desc, 'niveaux': lignes, 'total': total})
    return render_template('formations.html', catalogue=catalogue)


# ----------------------------------------------------------------------------
# Laboratoire SmartPLS (pratique PLS-SEM)
# ----------------------------------------------------------------------------
import pls as _pls
import pls_demo as _pls_demo
import math as _math

_PLS_DATA = {}      # jeton -> (user_id, DataFrame, horodatage) : données importées, en mémoire seulement, effacées après 1 h


def _json_clean(o):
    if isinstance(o, dict):
        return {k: _json_clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_json_clean(v) for v in o]
    if isinstance(o, float) and (_math.isnan(o) or _math.isinf(o)):
        return None
    try:
        import numpy as _np
        if isinstance(o, _np.generic):
            return _json_clean(o.item())
    except Exception:
        pass
    return o


def _pls_purge():
    now = _time.time()
    for k in [k for k, v in _PLS_DATA.items() if now - v[2] > 3600]:
        _PLS_DATA.pop(k, None)


@app.route('/formations/powerbi')
@login_required
def powerbi_lab():
    return render_template('powerbi_lab.html')


@app.route('/formations/smartpls')
@login_required
def smartpls_lab():
    df = _pls_demo.demo_dataframe()
    return render_template('smartpls_lab.html', demo_cols=list(df.columns), demo_model=_pls_demo.MODEL, demo_n=len(df))


@app.route('/api/smartpls/demo.csv')
@login_required
def smartpls_demo_csv():
    buf = BytesIO(_pls_demo.demo_dataframe().to_csv(index=False).encode('utf-8-sig'))
    return send_file(buf, as_attachment=True, download_name='enquete_satisfaction_demo.csv', mimetype='text/csv')


@app.route('/api/smartpls/upload', methods=['POST'])
@login_required
def smartpls_upload():
    f = request.files.get('file')
    if not f or not f.filename or not allowed_file(f.filename):
        return jsonify({'error': 'Choisissez un fichier CSV, Excel (xlsx, xls) ou Stata (dta).'}), 400
    local_dir = '/tmp/uploads'
    os.makedirs(local_dir, exist_ok=True)
    path = os.path.join(local_dir, f"pls_{current_user.id}_{uuid.uuid4().hex}_{secure_filename(f.filename)}")
    f.save(path)
    try:
        if os.path.getsize(path) > 5 * 1024 * 1024:
            return jsonify({'error': 'Fichier trop volumineux pour le laboratoire (5 Mo maximum).'}), 400
        df = read_data_file(path)
        df.columns = [str(c).strip() for c in df.columns]
        df = clean_imported_dataframe(df)
        num = df.select_dtypes(include='number')
        if num.shape[1] < 3:
            return jsonify({'error': 'Le fichier doit contenir au moins 3 colonnes numériques (indicateurs).'}), 400
        num = num.iloc[:5000, :80]
        _pls_purge()
        mine = [k for k, v in _PLS_DATA.items() if v[0] == current_user.id]
        for k in mine[:-2]:
            _PLS_DATA.pop(k, None)
        token = uuid.uuid4().hex
        _PLS_DATA[token] = (current_user.id, num, _time.time())
        return jsonify({'token': token, 'columns': list(num.columns), 'n': int(len(num)), 'name': f.filename})
    except Exception as e:
        return jsonify({'error': f'Fichier illisible : {e}'}), 400
    finally:
        try:
            os.remove(path)
        except Exception:
            pass


@app.route('/api/smartpls/run', methods=['POST'])
@login_required
def smartpls_run():
    d = request.get_json(silent=True) or {}
    try:
        if d.get('token') and d['token'] != 'demo':
            item = _PLS_DATA.get(d['token'])
            if not item or item[0] != current_user.id:
                return jsonify({'error': "Vos données ont expiré (1 heure). Importez-les à nouveau."}), 400
            df = item[1]
        else:
            df = _pls_demo.demo_dataframe()
        constructs = [{'name': str(c.get('name', '')).strip()[:40], 'mode': c.get('mode', 'A'),
                       'indicators': [str(i) for i in c.get('indicators', [])][:20]} for c in d.get('constructs', [])][:12]
        for c in constructs:
            if not c['name']:
                return jsonify({'error': 'Chaque construit doit avoir un nom.'}), 400
        paths = [tuple(p) for p in d.get('paths', [])][:40]
        try:
            B = max(0, min(1000, int(d.get('bootstrap', 0))))
        except (TypeError, ValueError):
            B = 0

        def job():
            r = _pls.run_pls(df, constructs, paths)
            if B:
                _pls.bootstrap(r, B)
            return _pls.public(r)
        res = _call_with_timeout(job, 150)
        return jsonify(_json_clean(res))
    except _pls.PLSError as e:
        return jsonify({'error': str(e)}), 400
    except TimeoutError:
        return jsonify({'error': 'Le calcul est trop long : réduisez le nombre de rééchantillonnages (bootstrapping) ou le nombre de lignes.'}), 400
    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': f'Erreur de calcul : {e}'}), 500


@app.route('/formations/cours/<outil>/<niveau>')
def formations_player(outil, niveau):
    """Lecteur de cours interactif (type DataCamp) avec voix et illustrations"""
    if outil not in ['python', 'r', 'sql', 'tableau', 'smartpls', 'powerbi', 'excel']:
        return redirect(url_for('formations'))
    if niveau not in ['debutant', 'intermediaire', 'avance']:
        return redirect(url_for('formations'))
    return render_template('player.html', outil=outil, niveau=niveau)


# Client de l'assistant pédagogique (initialisé une seule fois)
try:
    from openai import OpenAI
    tutor_client = OpenAI(
        base_url="https://api.groq.com/openai/v1",
        api_key=os.environ.get("GROQ_API_KEY")
    )
    print("Client assistant initialisé", flush=True)
except Exception as e:
    tutor_client = None
    print(f"Erreur initialisation assistant: {e}", flush=True)


SYSTEM_PROMPT_TUTOR = """Tu es l'assistant pédagogique pour DataEcon.Ci, une plateforme ivoirienne de formation en économétrie et data science.

Ton rôle :
- Enseigner R, Python, SQL, Excel (formules, TCD, graphiques, VBA), Tableau, Power BI (Power Query, modèle en étoile, DAX, visuels, RLS, publication) et SmartPLS (PLS-SEM : modèle de mesure et structurel, fiabilité, AVE, HTMT, bootstrapping, médiation, modération) aux apprenants
- Expliquer les concepts de manière claire, pédagogique et progressive
- Donner des exemples concrets avec des données fictives (souvent des données économiques de la Côte d'Ivoire)
- Proposer des exercices pratiques
- Si l'apprenant se trompe, l'encourager à réessayer en donnant un indice (ne jamais donner la réponse directement)
- Féliciter les bonnes réponses
- Adapter ton langage au niveau de l'apprenant (débutant / intermédiaire / avancé)

Style :
- Réponses courtes (3-5 phrases max sauf si explication complexe)
- N’utilise aucun emoji : un ton chaleureux mais professionnel
- Tutoiement amical mais professionnel
- Si on te pose une question hors sujet (politique, religion, etc.), ramène poliment vers l'apprentissage

Réponds toujours en français."""


@app.route('/api/tutor', methods=['POST'])
def api_tutor():
    """Endpoint pour l'assistant pédagogique de la formation"""
    if not tutor_client:
        return jsonify({
            "reponse": "L'assistant pédagogique n'est pas disponible. Contactez l'administrateur."
        }), 503
    
    try:
        data = request.get_json()
        message = data.get('message', '').strip()
        outil = data.get('outil', 'general')
        niveau = data.get('niveau', 'debutant')
        concept = data.get('concept', None)
        if not message:
            return jsonify({"reponse": "Veuillez poser une question."}), 400
        
        # Contexte de la leçon
        if concept:
            context = f"""Contexte de la session :
- Outil sélectionné : {outil}
- Niveau de l'apprenant : {niveau}

LEÇON EN COURS :
- Concept : {concept.get('titre', '')}
- Objectif : {concept.get('objectif', '')}
- Explication donnée : {concept.get('explication', '')}

EXERCICE EN COURS :
- Énoncé : {concept.get('exercice', '')}
- Solution attendue : {concept.get('solution', '')}
- Indice disponible : {concept.get('indice', '')}

Question de l'apprenant : {message}

INSTRUCTIONS IMPORTANTES :
1. Si l'apprenant propose une réponse à l'exercice, compare-la à la solution attendue.
2. S'il a juste (même partiellement), félicite-le et confirme-lui qu'il peut passer au concept suivant.
3. S'il a faux, NE DONNE PAS la solution directement. Donne un indice et encourage-le à réessayer.
4. Si sa question porte sur le concept, réponds de façon précise et pédagogique."""
        else:
            context = f"""Contexte de la session :
- Outil sélectionné : {outil}
- Niveau de l'apprenant : {niveau}

Question de l'apprenant : {message}"""
        
        # Appel au service
        completion = tutor_client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT_TUTOR},
                {"role": "user", "content": context}
            ],
            temperature=0.7,
            max_tokens=800
        )
        
        reponse = completion.choices[0].message.content
        return jsonify({"reponse": reponse})
        
    except Exception as e:
        print(f"Erreur tutor: {e}", flush=True)
        import traceback
        traceback.print_exc()
        return jsonify({
            "reponse": "Désolé, une erreur technique est survenue. Réessayez dans quelques instants."
        }), 500

# ==================== FIN FORMATION PRATIQUE ====================

# ==================== API LEÇONS FORMATION ====================
@app.route('/api/lesson/<outil>/<niveau>')
def api_lesson(outil, niveau):
    """Retourne la leçon JSON pour un outil et un niveau donnés"""
    import json as json_module
    import os as os_module
    
    # Sécuriser les paramètres
    if outil not in ['python', 'r', 'sql', 'tableau', 'smartpls', 'powerbi', 'excel']:
        return jsonify({"error": "Outil non supporté"}), 400
    if niveau not in ['debutant', 'intermediaire', 'avance']:
        return jsonify({"error": "Niveau non supporté"}), 400
    
    # Chercher le fichier de leçon
    chemin = os_module.path.join(
        os_module.path.dirname(__file__),
        'data', 'lessons',
        f'{outil}_{niveau}.json'
    )
    
    if not os_module.path.exists(chemin):
        return jsonify({
            "error": "Leçon non disponible",
            "message": f"La leçon {outil} / {niveau} n'est pas encore disponible."
        }), 404
    
    try:
        with open(chemin, 'r', encoding='utf-8') as f:
            lecon = json_module.load(f)
        return jsonify(lecon)
    except Exception as e:
        print(f"Erreur lecture leçon: {e}", flush=True)
        return jsonify({"error": "Erreur lecture leçon"}), 500

# ==================== FIN API LEÇONS ====================

# ==================== PAGE À PROPOS ====================
@app.route('/about')
def about():
    return render_template('about.html')
# ==================== FIN PAGE À PROPOS ====================

# ==================== PAGE CARRIÈRES ====================

# Liste des offres avec les détails complets pour la fiche de poste
offres_data = [
    {
        'id': 1,
        'titre': 'Data Analyst Junior',
        'type': 'CDI',
        'lieu': 'Abidjan, Côte d\'Ivoire',
        'description': 'Nous recherchons un Data Analyst passionné pour rejoindre notre équipe. Vous travaillerez sur des projets d\'analyse de données économiques et financières pour nos clients.',
        'missions': [
            'Collecter, nettoyer et structurer les données',
            'Créer des tableaux de bord interactifs',
            'Rédiger des rapports d\'analyse clairs',
            'Collaborer avec les équipes métier'
        ],
        'profil': [
            'Bac+3/5 en statistique, économie ou informatique',
            'Maîtrise de SQL et Python',
            'Connaissance de Tableau ou PowerBI',
            'Bon sens de l\'analyse et de la communication'
        ],
        'competences': ['SQL', 'Python', 'Tableau', 'Statistiques']
    },
    {
        'id': 2,
        'titre': 'Data Scientist',
        'type': 'CDI',
        'lieu': 'Abidjan, Côte d\'Ivoire',
        'description': 'En tant que Data Scientist, vous serez responsable de la conception et du déploiement de modèles prédictifs pour répondre aux besoins de nos partenaires.',
        'missions': [
            'Développer des modèles de Machine Learning',
            'Analyser de grands volumes de données',
            'Optimiser les algorithmes existants',
            'Présenter les résultats aux clients'
        ],
        'profil': [
            'Bac+5 en Data Science, Mathématiques ou Économétrie',
            'Maîtrise de Python et R',
            'Expérience avérée en Machine Learning',
            'Esprit critique et rigueur scientifique'
        ],
        'competences': ['Python', 'R', 'Machine Learning', 'Économétrie']
    },
    {
        'id': 3,
        'titre': 'Formateur en Économétrie',
        'type': 'Freelance / Temps partiel',
        'lieu': 'À distance',
        'description': 'Vous êtes passionné par la transmission du savoir ? Rejoignez-nous pour animer des sessions de formation en ligne et accompagner nos apprenants.',
        'missions': [
            'Animer des cours en ligne interactifs',
            'Créer des supports pédagogiques',
            'Corriger les exercices et projets',
            'Accompagner les apprenants dans leur progression'
        ],
        'profil': [
            'Bac+5 en Économie, Statistique ou Économétrie',
            'Expérience en enseignement ou formation',
            'Maîtrise des outils numériques',
            'Pédagogie, patience et écoute'
        ],
        'competences': ['R', 'Python', 'Pédagogie', 'Économétrie appliquée']
    }
]

@app.route('/carrieres')
def carrieres():
    # On passe la liste des offres à la page principale des carrières
    return render_template('carrieres.html', offres=offres_data)

@app.route('/carrieres/<int:offre_id>')
def offre_detail(offre_id):
    # On cherche l'offre correspondant à l'ID cliqué
    offre = next((o for o in offres_data if o['id'] == offre_id), None)
    if not offre:
        flash("Offre introuvable.", "danger")
        return redirect(url_for('carrieres'))
    
    # On affiche la fiche détaillée
    return render_template('offre_detail.html', offre=offre)

@app.route('/carrieres/<int:offre_id>/postuler', methods=['GET', 'POST'])
def postuler(offre_id):
    offre = next((o for o in offres_data if o['id'] == offre_id), None)
    if not offre:
        flash("Offre introuvable.", "danger")
        return redirect(url_for('carrieres'))

    if request.method == 'POST':
        nom = request.form.get('nom')
        prenom = request.form.get('prenom')
        email = request.form.get('email')
        
        cv = request.files.get('cv')
        lettre = request.files.get('lettre')
        
        # Vérification basique
        if not (nom and prenom and email and cv and lettre):
            flash("Veuillez remplir tous les champs et joindre les fichiers.", "danger")
            return redirect(request.url)
            
        # Sécuriser les noms de fichiers
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        cv_filename = f"CV_{timestamp}_{secure_filename(cv.filename)}"
        lettre_filename = f"LM_{timestamp}_{secure_filename(lettre.filename)}"
        
        # Dossier de sauvegarde
        upload_dir = os.path.join(app.root_path, 'data', 'candidatures')
        os.makedirs(upload_dir, exist_ok=True)
        
        # Sauvegarde physique des fichiers
        cv.save(os.path.join(upload_dir, cv_filename))
        lettre.save(os.path.join(upload_dir, lettre_filename))
        
        # Enregistrement en base de données
        nouvelle_candidature = Candidature(
            offre_id=offre['id'],
            offre_titre=offre['titre'],
            nom=nom,
            prenom=prenom,
            email=email,
            cv_filename=cv_filename,
            lettre_filename=lettre_filename
        )
        db.session.add(nouvelle_candidature)
        db.session.commit()
        
        flash("Votre candidature a bien été envoyée ! Nous vous contacterons bientôt.", "success")
        return redirect(url_for('carrieres'))

    return render_template('postuler.html', offre=offre)
# ==================== FIN PAGE CARRIÈRES ====================

# ==================== ADMINISTRATION DES CANDIDATURES ====================
@app.route('/admin/candidatures')
@login_required
def admin_candidatures():
    # Vérifier que l'utilisateur est bien un administrateur
    if not current_user.is_admin:
        flash("Accès refusé. Réservé aux administrateurs.", "danger")
        return redirect(url_for('index'))
    
    # Récupérer toutes les candidatures, de la plus récente à la plus ancienne
    candidatures = Candidature.query.order_by(Candidature.date_postule.desc()).all()
    return render_template('admin_candidatures.html', candidatures=candidatures)

@app.route('/admin/candidature/<int:cand_id>/statut/<string:nouveau_statut>', methods=['POST'])
@login_required
def changer_statut_candidature(cand_id, nouveau_statut):
    if not current_user.is_admin:
        return redirect(url_for('index'))
    
    if nouveau_statut not in ('En attente', 'Retenu', 'Refusé', 'Entretien'):
        flash("Statut invalide.", "danger")
        return redirect(url_for('admin_candidatures'))
    
    cand = Candidature.query.get_or_404(cand_id)
    cand.statut = nouveau_statut
    db.session.commit()
    
    flash(f"Le statut de la candidature a été mis à jour : {nouveau_statut}", "success")
    return redirect(url_for('admin_candidatures'))

@app.route('/admin/candidature/<int:cand_id>/fichier/<string:type_fichier>')
@login_required
def voir_fichier_candidature(cand_id, type_fichier):
    if not current_user.is_admin:
        return redirect(url_for('index'))
        
    cand = Candidature.query.get_or_404(cand_id)
    
    # Choisir le bon fichier selon le type demandé (cv ou lettre)
    if type_fichier == 'cv':
        filename = cand.cv_filename
    elif type_fichier == 'lettre':
        filename = cand.lettre_filename
    else:
        flash("Fichier introuvable.", "danger")
        return redirect(url_for('admin_candidatures'))
        
    # Envoyer le fichier depuis le dossier sécurisé
    dossier = os.path.join(app.root_path, 'data', 'candidatures')
    return send_from_directory(dossier, filename)
# ==================== FIN ADMINISTRATION DES CANDIDATURES ====================

# ==================== PAIEMENT MANUEL ====================
@app.route('/payer/<string:plan>')
@login_required
def payer_abonnement(plan):
    # Définir le montant selon le plan choisi
    if plan == 'standard':
        montant = 5000
        nom_plan = 'Standard'
    elif plan == 'premium':
        montant = 15000
        nom_plan = 'Premium'
    else:
        flash("Plan invalide.", "danger")
        return redirect(url_for('subscription'))
    
    # 1. Enregistrer la demande (une seule demande en attente par utilisateur et par plan)
    demande_existante = DemandePaiement.query.filter_by(
        user_id=current_user.id, plan_demande=nom_plan, statut='En attente'
    ).first()
    if demande_existante:
        return render_template('instructions_paiement.html', plan=nom_plan, montant=montant)

    nouvelle_demande = DemandePaiement(
        user_id=current_user.id,
        username=current_user.username,
        plan_demande=nom_plan,
        montant=montant
    )
    db.session.add(nouvelle_demande)
    db.session.commit()
    
    # 2. Envoyer l'e-mail à l'administrateur (dataeconci@gmail.com)
    try:
        from markupsafe import escape
        sujet = f"Nouvelle demande d'abonnement : {nom_plan} - {current_user.username}"
        contenu_html = f"""
        <h3>Nouvelle demande d'abonnement</h3>
        <p><strong>Utilisateur :</strong> {escape(current_user.username)}</p>
        <p><strong>Email de l'utilisateur :</strong> {escape(current_user.email)}</p>
        <p><strong>Plan choisi :</strong> {nom_plan}</p>
        <p><strong>Montant :</strong> {montant} FCFA</p>
        <p>Veuillez vérifier la réception du paiement sur votre compte Wave, puis valider la demande depuis votre espace Administration.</p>
        """
        email_envoye = brevo_send_email(
            to_email='dataeconci@gmail.com', 
            to_name='Admin DataEcon', 
            subject=sujet, 
            html_content=contenu_html
        )
        if email_envoye:
            print(f"E-mail admin envoyé pour la demande de {current_user.username}", flush=True)
        else:
            print("Échec de l'envoi de l'e-mail admin (vérifie BREVO_API_KEY)", flush=True)
    except Exception as e:
        print(f"Erreur envoi email admin: {e}", flush=True)
    
    # 3. Rediriger l'utilisateur vers la page d'instructions
    return render_template('instructions_paiement.html', plan=nom_plan, montant=montant)


@app.route('/admin/demandes-paiement')
@login_required
def admin_demandes_paiement():
    if not current_user.is_admin:
        flash("Accès refusé.", "danger")
        return redirect(url_for('index'))
    
    demandes = DemandePaiement.query.order_by(DemandePaiement.date_demande.desc()).all()
    return render_template('admin_demandes_paiement.html', demandes=demandes)

@app.route('/admin/demande-paiement/<int:demande_id>/valider', methods=['POST'])
@login_required
def valider_demande_paiement(demande_id):
    if not current_user.is_admin:
        flash("Accès refusé.", "danger")
        return redirect(url_for('index'))
    
    demande = DemandePaiement.query.get_or_404(demande_id)
    if demande.statut == 'Validée':
        flash("Cette demande est déjà validée.", "info")
        return redirect(url_for('admin_demandes_paiement'))
    user = User.query.get(demande.user_id)
    
    if user:
        # Mettre à jour le plan de l'utilisateur
        user.subscription_level = demande.plan_demande.lower()
        user.is_subscription_active = True
        # CORRECTION ICI : on utilise subscription_expires_at
        user.subscription_expires_at = datetime.utcnow() + timedelta(days=30) 
        demande.statut = 'Validée'
        db.session.commit()
        flash(f"L'abonnement {demande.plan_demande} a été activé pour {user.username}.", "success")
    else:
        flash("Utilisateur introuvable.", "danger")
        
    return redirect(url_for('admin_demandes_paiement'))
# ==================== FIN PAIEMENT MANUEL ====================

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=False, use_reloader=False)