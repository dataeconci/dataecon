"""Atelier temporaire : retrait des certificats de participation (R et RStudio, initiation à la modélisation).

- Codes à usage unique lié à un nom : seuls les empreintes (SHA-256) des codes sont dans le dépôt.
- La page de retrait disparaît automatiquement à la date de fin (24 février 2027 à 00 h, heure d'Abidjan = UTC).
- La vérification publique d'un certificat reste disponible après cette date.
"""
import os
import re
import json
import hashlib
from datetime import datetime, date
from flask import render_template, request, redirect, url_for, abort, send_file, flash
from flask_login import login_required, current_user

SEL = 'dataecon-atelier-r:'
FICHIER_CODES = os.path.join(os.path.dirname(__file__), 'data', 'atelier_codes.json')
TITRE = 'Atelier de formation R et RStudio'
SOUS_TITRE = 'Initiation à la modélisation - session de janvier 2027'


def date_fin():
    v = os.environ.get('ATELIER_FIN', '2027-02-24')
    try:
        return datetime.strptime(v, '%Y-%m-%d').date()
    except ValueError:
        return date(2027, 2, 24)


def actif():
    return datetime.utcnow().date() < date_fin()


def canon(code):
    c = re.sub(r'[^A-Z0-9]', '', (code or '').upper())
    return c if re.fullmatch(r'ATR[A-Z0-9]{8}', c) else ''


def empreinte(code_canon):
    return hashlib.sha256((SEL + code_canon).encode()).hexdigest()


def affichage(code_canon):
    return 'ATR-%s-%s' % (code_canon[3:7], code_canon[7:11])


def nom_propre(txt):
    txt = re.sub(r'\s+', ' ', (txt or '').strip())
    return txt if 2 <= len(txt) <= 60 and re.fullmatch(r"[^\W\d_]+(?:[ '\-’][^\W\d_]+)*", txt) else ''


def titre_prenoms(p):
    return ' '.join('-'.join(m.capitalize() for m in w.split('-')) for w in p.split(' '))


def _version_statique():
    """Numéro de version des fichiers du tableur et du lecteur (évite l'ancienne version en cache)."""
    base = os.path.join(os.path.dirname(__file__), 'static')
    m = 0
    for f in ('js/xl_engine.js', 'js/xl_vba.js', 'js/xl_check.js', 'js/xl_ui.js', 'js/player.js', 'css/excel.css'):
        try:
            m = max(m, int(os.path.getmtime(os.path.join(base, f))))
        except OSError:
            pass
    return m


def init_atelier(app, db):
    class AtelierCode(db.Model):
        __tablename__ = 'atelier_code'
        h = db.Column(db.String(64), primary_key=True)
        nom = db.Column(db.String(80))
        prenoms = db.Column(db.String(120))
        used_at = db.Column(db.DateTime)

        @property
        def titulaire(self):
            return '%s %s' % (titre_prenoms(self.prenoms or ''), (self.nom or '').upper())

    with app.app_context():
        try:
            db.create_all()
            with open(FICHIER_CODES, 'r', encoding='utf-8') as f:
                hashes = json.load(f)
            deja = {r.h for r in AtelierCode.query.with_entities(AtelierCode.h).all()}
            nouveaux = [AtelierCode(h=h) for h in hashes if h not in deja]
            if nouveaux:
                db.session.add_all(nouveaux)
                db.session.commit()
        except Exception as e:
            db.session.rollback()
            print('Atelier : initialisation des codes impossible : %s' % e, flush=True)

    @app.context_processor
    def _ctx_atelier():
        return {'atelier_actif': actif(), 'xlv': _version_statique()}

    def _pdf(rec, code_c):
        from certification import generer_pdf
        url = url_for('atelier_verifier', code=affichage(code_c), _external=True)
        return generer_pdf(rec.titulaire, TITRE, '', 0, rec.used_at, affichage(code_c), url, personnalise={
            'titre': 'CERTIFICAT DE PARTICIPATION',
            'phrase': 'a participé à l\'atelier de formation',
            'intitule': 'R et RStudio - Initiation à la modélisation',
            'detail': 'Session de janvier 2027, organisée par DataEcon.Ci'})

    @app.route('/atelier-r', methods=['GET', 'POST'])
    def atelier_r():
        if not actif():
            abort(404)
        ctx = dict(etape='saisie', code='', nom='', prenoms='', fin=date_fin())
        if request.method == 'POST':
            ip = request.headers.get('X-Forwarded-For', request.remote_addr or '').split(',')[0].strip()
            app.config['sec_hit']('atelier', ip)
            if app.config['sec_limited']('atelier', ip, 20, 15):
                flash('Trop de tentatives. Réessayez dans 15 minutes.', 'danger')
                return render_template('atelier_r.html', **ctx), 429
            cc = canon(request.form.get('code'))
            nom, prenoms = nom_propre(request.form.get('nom')), nom_propre(request.form.get('prenoms'))
            ctx.update(code=request.form.get('code', '')[:20], nom=request.form.get('nom', '')[:60],
                       prenoms=request.form.get('prenoms', '')[:60])
            rec = AtelierCode.query.get(empreinte(cc)) if cc else None
            if rec is None:
                flash('Code invalide. Vérifiez la saisie (format ATR-XXXX-XXXX).', 'danger')
                return render_template('atelier_r.html', **ctx), 400
            if rec.used_at is not None:
                # code déjà associé à un nom : nouveau téléchargement du même certificat
                return send_file(_pdf(rec, cc), mimetype='application/pdf', as_attachment=True,
                                 download_name='certificat_participation_atelier_R_RStudio.pdf')
            if not nom or not prenoms:
                flash('Indiquez votre nom et vos prénoms (lettres, espaces, tirets et apostrophes uniquement).', 'danger')
                return render_template('atelier_r.html', **ctx), 400
            if request.form.get('confirmer') != '1':
                ctx.update(etape='confirmer', apercu='%s %s' % (titre_prenoms(prenoms), nom.upper()))
                return render_template('atelier_r.html', **ctx)
            rec.nom, rec.prenoms, rec.used_at = nom, prenoms, datetime.utcnow()
            db.session.commit()
            return send_file(_pdf(rec, cc), mimetype='application/pdf', as_attachment=True,
                             download_name='certificat_participation_atelier_R_RStudio.pdf')
        return render_template('atelier_r.html', **ctx)

    @app.route('/atelier-r/verifier/<code>')
    def atelier_verifier(code):
        cc = canon(code)
        rec = AtelierCode.query.get(empreinte(cc)) if cc else None
        if rec is not None and rec.used_at is None:
            rec = None
        return render_template('atelier_verifier.html', rec=rec, code=affichage(cc) if cc else code[:20],
                               titre=TITRE, sous_titre=SOUS_TITRE)

    @app.route('/admin/atelier-codes', methods=['GET', 'POST'])
    @login_required
    def admin_atelier_codes():
        if not current_user.is_admin:
            abort(403)
        if request.method == 'POST':
            rec = AtelierCode.query.get(request.form.get('h', ''))
            if rec is not None:
                rec.nom = rec.prenoms = rec.used_at = None
                db.session.commit()
                flash('Code réinitialisé : il peut être réutilisé avec une nouvelle saisie.', 'success')
            return redirect(url_for('admin_atelier_codes'))
        utilises = AtelierCode.query.filter(AtelierCode.used_at.isnot(None)).order_by(AtelierCode.used_at.desc()).all()
        total = AtelierCode.query.count()
        return render_template('admin_atelier_codes.html', utilises=utilises, total=total, fin=date_fin(), actif=actif())

    return AtelierCode
