"""Durcissement de la sécurité : clé secrète, cookies, CSRF (vérification d'origine), limitation des tentatives,
en-têtes HTTP, politique de mots de passe."""
import hmac
import os
import secrets
import time
from datetime import datetime, timedelta
from urllib.parse import urlparse

from flask import request, abort, session
from flask.sessions import SecureCookieSessionInterface
from werkzeug.middleware.proxy_fix import ProxyFix

DEFAULT_KEYS = {'dev-secret-key-change-in-production', 'changeme', 'secret', ''}
SAFE_METHODS = {'GET', 'HEAD', 'OPTIONS'}

COMMON_PASSWORDS = {
    '123456', '1234567', '12345678', '123456789', '1234567890', '123123', '111111', '000000', 'azerty', 'azerty123',
    'azertyuiop', 'qwerty', 'qwerty123', 'qwertyuiop', 'password', 'password1', 'password123', 'motdepasse', 'motdepasse1',
    'abc123', 'abcd1234', 'admin', 'admin123', 'admin1234', 'iloveyou', 'dataecon', 'dataecon1', 'dataecon123', 'dataeconci',
    'welcome', 'welcome1', 'bonjour', 'bonjour123', 'abidjan', 'abidjan123', 'cotedivoire', 'ivoire', 'ivoire225', 'test1234',
    'letmein', 'passw0rd', 'p@ssw0rd', 'azerty1', 'azerty12', 'qwerty12', 'qwerty1', '1q2w3e4r', '1qaz2wsx', 'football', 'master',
}


class _Interface(SecureCookieSessionInterface):
    """Cookie de session « Secure » dès que la connexion est en HTTPS (fonctionne aussi en HTTP local)."""
    def get_cookie_secure(self, app):
        try:
            return bool(request.is_secure)
        except RuntimeError:
            return False


def harden_config(app):
    """À appeler juste après la définition de SECRET_KEY, avant toute création de jeton signé."""
    key = app.config.get('SECRET_KEY') or ''
    if key in DEFAULT_KEYS:
        # Aucune clé fournie : on génère une clé forte, stockée de façon persistante et partagée par tous les workers.
        folder = os.path.join(app.root_path, 'data')
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, '.secret_key')
        try:
            import fcntl
            with open(path, 'a+') as fh:
                fcntl.flock(fh, fcntl.LOCK_EX)
                fh.seek(0)
                key = fh.read().strip()
                if len(key) < 48:
                    key = secrets.token_hex(32)
                    fh.seek(0)
                    fh.truncate()
                    fh.write(key)
                    fh.flush()
                try:
                    os.chmod(path, 0o600)
                except OSError:
                    pass
        except Exception:
            key = secrets.token_hex(32)
        app.config['SECRET_KEY'] = key
        print('SECURITE : aucune SECRET_KEY définie, une clé forte a été générée et stockée dans data/.secret_key', flush=True)
    elif len(key) < 32:
        print('SECURITE : la SECRET_KEY est courte (moins de 32 caractères), utilisez une valeur aléatoire plus longue.', flush=True)

    app.config.update(
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE='Lax',
        REMEMBER_COOKIE_HTTPONLY=True,
        REMEMBER_COOKIE_SAMESITE='Lax',
        REMEMBER_COOKIE_DURATION=timedelta(days=14),
        PERMANENT_SESSION_LIFETIME=timedelta(days=14),
    )
    app.session_interface = _Interface()
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=0)


def client_ip():
    return (request.remote_addr or '0.0.0.0')[:64]


def _same_origin(url):
    try:
        p = urlparse(url)
    except ValueError:
        return False
    if not p.netloc:
        return False
    allowed = {request.host.lower()}
    extra = os.environ.get('ALLOWED_HOSTS', '')
    allowed.update(h.strip().lower() for h in extra.split(',') if h.strip())
    return p.netloc.lower() in allowed


def password_problem(pw, username=None):
    """Retourne un message d'erreur, ou None si le mot de passe est acceptable."""
    pw = pw or ''
    if len(pw) < 8:
        return 'Le mot de passe doit comporter au moins 8 caractères.'
    if len(pw) > 128:
        return 'Le mot de passe est trop long (128 caractères maximum).'
    if not any(c.isalpha() for c in pw) or not any(c.isdigit() for c in pw):
        return 'Le mot de passe doit contenir des lettres et des chiffres.'
    if pw.lower() in COMMON_PASSWORDS or (username and pw.lower() == str(username).lower()):
        return 'Ce mot de passe est trop courant. Choisissez-en un plus difficile à deviner.'
    return None


def init_security(app, db):
    class SecurityEvent(db.Model):
        __tablename__ = 'security_event'
        id = db.Column(db.Integer, primary_key=True)
        kind = db.Column(db.String(24), nullable=False, index=True)
        key = db.Column(db.String(200), nullable=False, index=True)
        created_at = db.Column(db.DateTime, default=datetime.utcnow, index=True)

    def hit(kind, key):
        try:
            db.session.add(SecurityEvent(kind=kind, key=str(key)[:200]))
            db.session.commit()
            if secrets.randbelow(100) == 0:  # nettoyage occasionnel
                SecurityEvent.query.filter(SecurityEvent.created_at < datetime.utcnow() - timedelta(days=2)).delete()
                db.session.commit()
        except Exception:
            db.session.rollback()

    def count(kind, key, minutes):
        try:
            since = datetime.utcnow() - timedelta(minutes=minutes)
            return SecurityEvent.query.filter(SecurityEvent.kind == kind, SecurityEvent.key == str(key)[:200],
                                              SecurityEvent.created_at >= since).count()
        except Exception:
            db.session.rollback()
            return 0

    def clear(kind, key):
        try:
            SecurityEvent.query.filter_by(kind=kind, key=str(key)[:200]).delete()
            db.session.commit()
        except Exception:
            db.session.rollback()

    def limited(kind, key, limit, minutes):
        return count(kind, key, minutes) >= limit

    app.config['sec_hit'] = hit
    app.config['sec_count'] = count
    app.config['sec_clear'] = clear
    app.config['sec_limited'] = limited
    app.config['sec_password_problem'] = password_problem
    app.config['sec_compare'] = lambda a, b: hmac.compare_digest(str(a or '').encode(), str(b or '').encode())

    # ---- CSRF : vérification de l'origine des requêtes qui modifient des données ----
    @app.before_request
    def _csrf_origin_check():
        if request.method in SAFE_METHODS or request.endpoint == 'static':
            return None
        if request.headers.get('Sec-Fetch-Site') == 'cross-site':
            abort(403)
        origin = request.headers.get('Origin')
        if origin is not None:
            if not _same_origin(origin):
                abort(403)
            return None
        referer = request.headers.get('Referer')
        if referer and not _same_origin(referer):
            abort(403)
        return None

    # ---- en-têtes de sécurité ----
    @app.after_request
    def _security_headers(resp):
        h = resp.headers
        h.setdefault('X-Content-Type-Options', 'nosniff')
        h.setdefault('X-Frame-Options', 'SAMEORIGIN')
        h.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
        h.setdefault('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
        h.setdefault('X-Permitted-Cross-Domain-Policies', 'none')
        h.setdefault('Content-Security-Policy', "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'")
        if request.is_secure:
            h.setdefault('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
        # Pages privées : ne pas laisser le navigateur ou un proxy les conserver
        try:
            from flask_login import current_user
            if request.endpoint != 'static' and current_user.is_authenticated and (h.get('Content-Type', '').startswith('text/html')):
                h['Cache-Control'] = 'no-store, private'
        except Exception:
            pass
        return resp

    return SecurityEvent
