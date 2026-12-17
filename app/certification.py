# -*- coding: utf-8 -*-
"""
Examens de certification et certificats DataEcon.Ci

Règles :
- un examen par cours (outil + niveau), en 3 parties :
    A. 40 questions à choix multiple tirées au hasard (options mélangées)
    B. 25 questions à réponse rédigée (correction par concepts attendus)
    C. un atelier pratique sur un jeu de données de plus de 5000 observations, selon le métier choisi
  durée limitée (3 h), pondération 30/30/40, note de passage 70 % avec au moins 50 % à chaque partie
- 2 tentatives maximum ; après 2 échecs consécutifs, nouvelle tentative possible
  30 jours après le second échec
- la correction se fait uniquement côté serveur
- un certificat PDF (avec code unique et QR code) est délivré en cas de réussite
"""
import os
import json
import random
import secrets
from io import BytesIO
from datetime import datetime, timedelta

from flask import (render_template, redirect, url_for, flash, request, send_file,
                   abort)
from flask_login import login_required, current_user

OUTILS = {'python': 'Python', 'r': 'R', 'sql': 'SQL', 'tableau': 'Tableau', 'smartpls': 'SmartPLS', 'powerbi': 'Power BI', 'excel': 'Excel'}
NIVEAUX = {'debutant': 'Débutant', 'intermediaire': 'Intermédiaire', 'avance': 'Avancé'}

NB_QCM = 40
NB_OUVERTES = 25
NB_QUESTIONS = NB_QCM + NB_OUVERTES      # compatibilité
DUREE_MIN = 180
NOTE_PASSAGE = 70          # pourcentage global
MIN_PARTIE = 50            # pourcentage minimal dans chaque partie
POIDS = {'qcm': 30, 'ouvertes': 30, 'pratique': 40}
MAX_TENTATIVES = 2
BLOCAGE_JOURS = 30

# Paiement du certificat : 5 dollars US, converti en FCFA (taux modifiable par variable d'environnement)
import os as _os
PRIX_USD = float(_os.environ.get('CERT_PRIX_USD', '5'))
TAUX_USD_XOF = float(_os.environ.get('CERT_TAUX_USD_XOF', '600'))
PRIX_XOF = int(-(-PRIX_USD * TAUX_USD_XOF // 100) * 100)          # arrondi aux 100 FCFA supérieurs (3 000 FCFA par défaut)
WAVE_LIEN = _os.environ.get('CERT_WAVE_LIEN', 'https://pay.wave.com/m/M_ci_BBSbYjlQgoxi/c/ci/')

EXAM_DIR = os.path.join(os.path.dirname(__file__), 'data', 'exams')


# ---------------------------------------------------------------- logique pure
def etat_tentatives(tentatives, maintenant=None):
    """
    tentatives : liste de dicts {started_at, submitted_at, passed} (soumises, ordre quelconque).
    Retourne {'restantes': int, 'bloque_jusqu_au': datetime|None, 'bloque': bool, 'echecs': int}
    Un cycle = 2 échecs ; le verrou dure 30 jours à partir de la soumission du 2e échec ;
    une fois le verrou levé, le compteur repart à zéro.
    """
    maintenant = maintenant or datetime.utcnow()
    echecs = 0
    verrou = None
    for t in sorted(tentatives, key=lambda x: x['started_at']):
        if verrou and t['started_at'] >= verrou:
            echecs, verrou = 0, None
        if t.get('passed'):
            continue
        echecs += 1
        if echecs >= MAX_TENTATIVES:
            verrou = t['submitted_at'] + timedelta(days=BLOCAGE_JOURS)
    if verrou and maintenant >= verrou:
        echecs, verrou = 0, None
    bloque = bool(verrou and maintenant < verrou)
    return {
        'restantes': 0 if bloque else max(0, MAX_TENTATIVES - echecs),
        'bloque_jusqu_au': verrou if bloque else None,
        'bloque': bloque,
        'echecs': echecs,
    }


def charger_banque(outil, niveau):
    chemin = os.path.join(EXAM_DIR, f'{outil}_{niveau}.json')
    if not os.path.exists(chemin):
        return []
    with open(chemin, 'r', encoding='utf-8') as f:
        return json.load(f).get('questions', [])


def charger_ouvertes(outil, niveau):
    chemin = os.path.join(EXAM_DIR, f'{outil}_{niveau}.json')
    if not os.path.exists(chemin):
        return []
    with open(chemin, 'r', encoding='utf-8') as f:
        return json.load(f).get('ouvertes', [])


_METIERS = None


def charger_metiers():
    global _METIERS
    if _METIERS is None:
        chemin = os.path.join(os.path.dirname(__file__), 'data', 'metiers.json')
        try:
            with open(chemin, 'r', encoding='utf-8') as f:
                _METIERS = {m['code']: m for m in json.load(f)}
        except Exception:
            _METIERS = {}
    return _METIERS


def charger_pratique(metier):
    chemin = os.path.join(EXAM_DIR, 'pratique', f'{metier}.json')
    if metier not in charger_metiers() or not os.path.exists(chemin):
        return {'regle': '', 'taches': []}
    with open(chemin, 'r', encoding='utf-8') as f:
        return json.load(f)


def taches_niveau(metier, niveau):
    """Liste de (indice, tâche) du niveau demandé."""
    return [(i, t) for i, t in enumerate(charger_pratique(metier)['taches']) if t['niveau'] == niveau]


def charger_taches_xl(niveau):
    """Épreuves d'atelier propres à Excel (vérifiées dans le classeur) : liste de dicts {id, enonce, verif, poids}."""
    chemin = os.path.join(EXAM_DIR, 'excel_ateliers.json')
    try:
        with open(chemin, 'r', encoding='utf-8') as f:
            return json.load(f).get(niveau, [])
    except Exception:
        return []


def examen_disponible(outil, niveau):
    if outil == 'excel':
        return bool(charger_metiers()) and len(taches_niveau(next(iter(charger_metiers()), ''), niveau)) >= 8
    return len(charger_banque(outil, niveau)) >= 30 and bool(charger_metiers())


def tirer_questions(banque, n=NB_QCM):
    """Tire n questions et mélange les options. Retourne la liste de dicts stockés en base."""
    choix = random.sample(banque, min(n, len(banque)))
    sortie = []
    for q in choix:
        ordre = list(range(len(q['options'])))
        random.shuffle(ordre)
        sortie.append({'id': q['id'], 'ordre': ordre})
    return sortie


def tirer_examen(outil, niveau, metier):
    """Tirage complet des trois parties (stocké en base)."""
    banque_o = charger_ouvertes(outil, niveau)
    ouv = random.sample(banque_o, NB_OUVERTES) if len(banque_o) >= NB_OUVERTES else []
    if outil == 'excel':
        return {'qcm': [], 'ouvertes': [], 'pratique': [i for i, _ in taches_niveau(metier, niveau)],
                'xl': [t['id'] for t in charger_taches_xl(niveau)]}
    return {'qcm': tirer_questions(charger_banque(outil, niveau)), 'ouvertes': [q['id'] for q in ouv],
            'pratique': [i for i, _ in taches_niveau(metier, niveau)]}


def _norm(txt):
    import unicodedata, re
    t = unicodedata.normalize('NFKD', str(txt or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9%.]+', ' ', t).strip()


def corriger_ouvertes(banque, ids, reponses):
    """Chaque question porte des groupes de concepts attendus (alternatives séparées par |).
    Score de la question = part des groupes retrouvés dans la réponse (réponse d'au moins 3 mots)."""
    par_id = {q['id']: q for q in banque}
    total, details = 0.0, []
    for qid in ids:
        q = par_id.get(qid)
        if not q:
            continue
        rep = (reponses.get(qid) or '')[:1500]
        n = _norm(rep)
        trouves, manques = [], []
        for g in q.get('mots_cles', []):
            alts = [_norm(a) for a in str(g).split('|') if _norm(a)]
            (trouves if len(n.split()) >= 3 and any(a in n for a in alts) else manques).append(str(g).split('|')[0])
        nb = max(1, len(q.get('mots_cles', [])))
        sc = len(trouves) / nb
        total += sc
        details.append({'theme': q.get('theme', ''), 'question': q['question'], 'reponse': rep, 'score': round(sc, 2),
                        'trouves': trouves, 'manques': manques, 'modele': q.get('modele', '')})
    return round(100.0 * total / max(1, len(details)), 1), details


def _nombre(v):
    import re
    t = str(v or '').replace('\u00a0', ' ').replace('\u202f', ' ').lower()
    t = re.sub(r'(fcfa|f cfa|xof|%|millions?|m)\b', '', t).replace(' ', '').replace(',', '.')
    try:
        return float(t)
    except ValueError:
        return None


def corriger_pratique(metier, indices, reponses, formules=None):
    taches = charger_pratique(metier)['taches']
    ok_n, details = 0, []
    for i in indices:
        if i >= len(taches):
            continue
        t = taches[i]
        rep = (reponses.get(str(i)) or '').strip()
        if t['type'] == 'txt':
            ok = bool(rep) and _norm(rep) == _norm(t['reponse'])
        else:
            v = _nombre(rep)
            att = float(t['reponse'])
            if v is None:
                ok = False
            elif t['tol'] == 0:
                ok = abs(v - att) < 0.5
            else:
                ok = abs(v - att) <= max(t['tol'] * abs(att), 0.0051)
        note = ''
        if ok and formules is not None:
            f = (formules.get(str(i)) or '').strip()
            if not f.startswith('='):
                ok, note = False, 'Réponse exacte, mais elle doit être obtenue par une formule dans le classeur.'
        ok_n += 1 if ok else 0
        details.append({'enonce': t['enonce'], 'reponse': rep, 'ok': ok, 'note': note})
    return round(100.0 * ok_n / max(1, len(details)), 1), details


def corriger_ateliers_xl(niveau, ids, declares, code_vba=''):
    """Ateliers vérifiés par le classeur côté navigateur ; le serveur contrôle la cohérence (macro présente si exigée)."""
    par_id = {t['id']: t for t in charger_taches_xl(niveau)}
    ok_n, details = 0, []
    for tid in ids:
        t = par_id.get(tid)
        if not t:
            continue
        ok = bool(declares.get(tid))
        if ok and t.get('vba') and len((code_vba or '').strip()) < 20:
            ok = False
        ok_n += 1 if ok else 0
        details.append({'enonce': t['enonce'], 'reponse': 'Vérifié dans le classeur' if ok else '', 'ok': ok, 'note': ''})
    return round(100.0 * ok_n / max(1, len(details)), 1) if details else None, details


def corriger(banque, tirage, reponses):
    """reponses : {question_id: index affiché choisi}. Retourne (score_pct, bonnes, details)."""
    par_id = {q['id']: q for q in banque}
    bonnes = 0
    details = []
    for t in tirage:
        q = par_id.get(t['id'])
        if not q:
            continue
        ordre = t['ordre']
        bonne_pos = ordre.index(q['correct'])
        choisi = reponses.get(t['id'])
        ok = choisi is not None and choisi == bonne_pos
        bonnes += 1 if ok else 0
        details.append({
            'theme': q.get('theme', ''),
            'question': q['question'],
            'code': q.get('code', ''),
            'options': [q['options'][i] for i in ordre],
            'choisi': choisi,
            'bonne': bonne_pos,
            'ok': ok,
            'explication': q.get('explication', ''),
        })
    total = max(1, len(details))
    return round(100.0 * bonnes / total, 1), bonnes, details


# ---------------------------------------------------------------- PDF
def generer_pdf(nom_complet, outil_nom, niveau_nom, score, date_emission, code, url_verif, personnalise=None):
    """personnalise (optionnel) : dict titre, phrase, intitule, detail pour d'autres types d'attestation."""
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.colors import HexColor, white
    from reportlab.pdfgen import canvas
    from reportlab.graphics.barcode import qr
    from reportlab.graphics.shapes import Drawing
    from reportlab.graphics import renderPDF

    navy, steel, gold = HexColor('#0b2a4a'), HexColor('#1f5f99'), HexColor('#c2a15a')
    W, H = landscape(A4)
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=(W, H))
    c.setTitle(f'Certificat DataEcon.Ci - {outil_nom} {niveau_nom}')
    c.setAuthor('DataEcon.Ci')

    c.setFillColor(HexColor('#fbfaf6'))
    c.rect(0, 0, W, H, stroke=0, fill=1)
    # bandeau latéral
    c.setFillColor(navy)
    c.rect(0, 0, 56, H, stroke=0, fill=1)
    c.setFillColor(gold)
    c.rect(56, 0, 5, H, stroke=0, fill=1)
    # cadre
    c.setStrokeColor(gold)
    c.setLineWidth(1.2)
    c.rect(84, 28, W - 112, H - 56, stroke=1, fill=0)
    c.setStrokeColor(navy)
    c.setLineWidth(0.5)
    c.rect(90, 34, W - 124, H - 68, stroke=1, fill=0)

    cx = 61 + (W - 61) / 2
    c.setFillColor(navy)
    c.setFont('Helvetica-Bold', 13)
    c.drawCentredString(cx, H - 78, 'DATAECON.CI')
    c.setFillColor(gold)
    c.setLineWidth(1)
    c.setStrokeColor(gold)
    c.line(cx - 40, H - 88, cx + 40, H - 88)

    c.setFillColor(navy)
    c.setFont('Times-Bold', 38 if not personnalise else 32)
    c.drawCentredString(cx, H - 142, (personnalise or {}).get('titre', 'CERTIFICAT DE RÉUSSITE'))
    c.setFont('Helvetica', 12)
    c.setFillColor(HexColor('#475569'))
    c.drawCentredString(cx, H - 172, 'Il est certifié que')

    # nom (réduit si trop long)
    taille = 34
    c.setFont('Times-BoldItalic', taille)
    while c.stringWidth(nom_complet, 'Times-BoldItalic', taille) > W - 260 and taille > 16:
        taille -= 2
    c.setFont('Times-BoldItalic', taille)
    c.setFillColor(steel)
    c.drawCentredString(cx, H - 218, nom_complet)
    c.setStrokeColor(gold)
    c.line(cx - 190, H - 230, cx + 190, H - 230)

    c.setFillColor(HexColor('#475569'))
    c.setFont('Helvetica', 12)
    c.drawCentredString(cx, H - 258, (personnalise or {}).get('phrase', 'a validé avec succès l\'examen de certification du cours'))
    c.setFillColor(navy)
    c.setFont('Helvetica-Bold', 22)
    c.drawCentredString(cx, H - 292, (personnalise or {}).get('intitule', f'{outil_nom} - niveau {niveau_nom}'))
    c.setFillColor(HexColor('#475569'))
    c.setFont('Helvetica', 12)
    c.drawCentredString(cx, H - 320, (personnalise or {}).get('detail', f'avec une note de {score:.0f} % (seuil de réussite : {NOTE_PASSAGE} %)'))

    # pied : date, code, QR
    c.setFont('Helvetica', 10)
    c.setFillColor(HexColor('#475569'))
    c.drawString(120, 86, 'Date de délivrance')
    c.setFont('Helvetica-Bold', 12)
    c.setFillColor(navy)
    c.drawString(120, 70, date_emission.strftime('%d/%m/%Y'))

    c.setFont('Helvetica', 10)
    c.setFillColor(HexColor('#475569'))
    c.drawCentredString(cx, 86, 'Code de vérification')
    c.setFont('Courier-Bold', 13)
    c.setFillColor(navy)
    c.drawCentredString(cx, 70, code)
    c.setFont('Helvetica', 8)
    c.setFillColor(HexColor('#64748b'))
    c.drawCentredString(cx, 54, url_verif)

    # signature manuscrite du fondateur
    sig_path = os.path.join(os.path.dirname(__file__), 'static', 'images', 'signature.png')
    sx = W - 330
    c.setStrokeColor(navy)
    c.setLineWidth(0.6)
    c.line(sx - 70, 120, sx + 70, 120)
    if os.path.exists(sig_path):
        from reportlab.lib.utils import ImageReader
        img = ImageReader(sig_path)
        iw, ih = img.getSize()
        hh = 68
        ww = hh * iw / ih
        c.drawImage(img, sx - ww / 2, 122, width=ww, height=hh, mask='auto')
    c.setFont('Helvetica-Bold', 9)
    c.setFillColor(navy)
    c.drawCentredString(sx, 108, 'Innocent GAN KADOH')
    c.setFont('Helvetica', 8)
    c.setFillColor(HexColor('#64748b'))
    c.drawCentredString(sx, 97, 'DataEcon.Ci')

    widget = qr.QrCodeWidget(url_verif)
    b = widget.getBounds()
    taille_qr = 74
    d = Drawing(taille_qr, taille_qr, transform=[taille_qr / (b[2] - b[0]), 0, 0, taille_qr / (b[3] - b[1]), 0, 0])
    d.add(widget)
    renderPDF.draw(d, c, W - 190, 44)
    c.setFont('Helvetica', 7)
    c.drawCentredString(W - 153, 38, 'Scanner pour vérifier')

    c.showPage()
    c.save()
    buf.seek(0)
    return buf


# ---------------------------------------------------------------- enregistrement
def init_certification(app, db, User, notify=None):

    class ExamAttempt(db.Model):
        __tablename__ = 'exam_attempt'
        id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False, index=True)
        outil = db.Column(db.String(20), nullable=False)
        niveau = db.Column(db.String(20), nullable=False)
        started_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
        submitted_at = db.Column(db.DateTime)
        score = db.Column(db.Float)
        passed = db.Column(db.Boolean, default=False)
        tirage = db.Column(db.Text, nullable=False)       # JSON {qcm:[{id,ordre}], ouvertes:[id], pratique:[indices]}
        metier = db.Column(db.String(40))
        scores = db.Column(db.Text)                       # JSON {qcm, ouvertes, pratique}
        reponses = db.Column(db.Text)                     # JSON {id: index}
        details = db.Column(db.Text)                      # JSON corrigé

    class Certificate(db.Model):
        __tablename__ = 'certificate'
        id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False, index=True)
        outil = db.Column(db.String(20), nullable=False)
        niveau = db.Column(db.String(20), nullable=False)
        code = db.Column(db.String(24), unique=True, nullable=False, index=True)
        score = db.Column(db.Float, nullable=False)
        holder_name = db.Column(db.String(200), nullable=False)
        issued_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
        paiement = db.Column(db.String(20), default='a_payer')    # a_payer | en_verification | paye
        wave_ref = db.Column(db.String(80))
        wave_tel = db.Column(db.String(30))
        paiement_declare_at = db.Column(db.DateTime)
        paye_at = db.Column(db.DateTime)
        __table_args__ = (db.UniqueConstraint('user_id', 'outil', 'niveau', name='uq_cert_user_course'),)

        @property
        def est_paye(self):
            return self.paiement == 'paye'

    def migrer_paiement():
        """Ajoute les colonnes de paiement (PostgreSQL). Les certificats déjà délivrés restent valides (statut 'paye')."""
        from sqlalchemy import text
        try:
            db.session.execute(text("ALTER TABLE certificate ADD COLUMN IF NOT EXISTS paiement VARCHAR(20) DEFAULT 'paye'"))
            db.session.execute(text("ALTER TABLE certificate ALTER COLUMN paiement SET DEFAULT 'a_payer'"))
            db.session.execute(text("ALTER TABLE certificate ADD COLUMN IF NOT EXISTS wave_ref VARCHAR(80)"))
            db.session.execute(text("ALTER TABLE certificate ADD COLUMN IF NOT EXISTS wave_tel VARCHAR(30)"))
            db.session.execute(text("ALTER TABLE certificate ADD COLUMN IF NOT EXISTS paiement_declare_at TIMESTAMP"))
            db.session.execute(text("ALTER TABLE certificate ADD COLUMN IF NOT EXISTS paye_at TIMESTAMP"))
            db.session.execute(text("ALTER TABLE exam_attempt ADD COLUMN IF NOT EXISTS metier VARCHAR(40)"))
            db.session.execute(text("ALTER TABLE exam_attempt ADD COLUMN IF NOT EXISTS scores TEXT"))
            db.session.commit()
        except Exception as e:
            print(f"Migration paiement certificat : {e}", flush=True)
            db.session.rollback()

    app.jinja_env.globals.update(CERT_PRIX_USD=PRIX_USD, CERT_PRIX_XOF=PRIX_XOF)
    app.config['migrer_paiement_certificat'] = migrer_paiement
    app.config['ExamAttempt'] = ExamAttempt
    app.config['Certificate'] = Certificate

    # ----- helpers
    def _valide(outil, niveau):
        return outil in OUTILS and niveau in NIVEAUX

    def _acces(niveau):
        return current_user.has_access(NIVEAUX[niveau])

    def _nom(user):
        n = f'{user.first_name or ""} {user.last_name or ""}'.strip()
        return n or user.username

    def _repons(att):
        """Réponses sauvegardées au format {'q': {}, 'o': {}, 'p': {}} (ancien format = QCM seul)."""
        try:
            d = json.loads(att.reponses) if att.reponses else {}
        except Exception:
            d = {}
        if not isinstance(d, dict) or not ({'q', 'o', 'p', 'f', 'x'} & set(d)):
            d = {'q': d if isinstance(d, dict) else {}}
        return {'q': d.get('q', {}), 'o': d.get('o', {}), 'p': d.get('p', {}), 'f': d.get('f', {}), 'x': d.get('x', {}), 'vba': d.get('vba', '')}

    def _tirage(att):
        t = json.loads(att.tirage)
        if isinstance(t, list):          # ancien format : QCM seul
            t = {'qcm': t, 'ouvertes': [], 'pratique': []}
        return t

    def _finaliser(att, reponses):
        tirage = _tirage(att)
        banque = charger_banque(att.outil, att.niveau)
        if att.outil == 'excel':
            sq, det_q, so, det_o = None, [], None, []
            sv, det_v = (corriger_pratique(att.metier, tirage['pratique'], reponses.get('p', {}), reponses.get('f', {}))
                         if tirage['pratique'] and att.metier else (None, []))
            sx, det_x = corriger_ateliers_xl(att.niveau, tirage.get('xl', []), reponses.get('x', {}), reponses.get('vba', ''))
            if sv is not None and sx is not None:
                sp = round(0.7 * sv + 0.3 * sx, 1)
            else:
                sp = sv if sv is not None else sx
            det_p = det_v + det_x
        else:
            sq, bonnes, det_q = corriger(banque, tirage['qcm'], reponses.get('q', {}))
            so, det_o = (corriger_ouvertes(charger_ouvertes(att.outil, att.niveau), tirage['ouvertes'], reponses.get('o', {}))
                         if tirage['ouvertes'] else (None, []))
            sp, det_p = (corriger_pratique(att.metier, tirage['pratique'], reponses.get('p', {}))
                         if tirage['pratique'] and att.metier else (None, []))
        parts = {'qcm': sq, 'ouvertes': so, 'pratique': sp}
        actifs = {k: v for k, v in parts.items() if v is not None}
        score = round(sum(v * POIDS[k] for k, v in actifs.items()) / sum(POIDS[k] for k in actifs), 1)
        att.submitted_at = datetime.utcnow()
        att.reponses = json.dumps(reponses, ensure_ascii=False)
        att.score = score
        att.scores = json.dumps(parts)
        att.passed = score >= NOTE_PASSAGE and all(v >= MIN_PARTIE for v in actifs.values())
        att.details = json.dumps({'qcm': det_q, 'ouvertes': det_o, 'pratique': det_p}, ensure_ascii=False)
        if att.passed:
            deja = Certificate.query.filter_by(user_id=att.user_id, outil=att.outil, niveau=att.niveau).first()
            if not deja:
                user = db.session.get(User, att.user_id)
                db.session.add(Certificate(
                    user_id=att.user_id, outil=att.outil, niveau=att.niveau,
                    code='DEC-' + secrets.token_hex(5).upper(),
                    score=score, holder_name=_nom(user), paiement='a_payer'))
        db.session.commit()

    def _expirer_ouvertes(user_id, outil=None, niveau=None):
        """Clôture les tentatives ouvertes dont le temps est écoulé (comptées comme soumises)."""
        q = ExamAttempt.query.filter_by(user_id=user_id, submitted_at=None)
        if outil:
            q = q.filter_by(outil=outil, niveau=niveau)
        limite = datetime.utcnow() - timedelta(minutes=DUREE_MIN + 1)
        for att in q.all():
            if att.started_at < limite:
                _finaliser(att, _repons(att))

    def _etat(user_id, outil, niveau):
        soumises = ExamAttempt.query.filter(
            ExamAttempt.user_id == user_id, ExamAttempt.outil == outil,
            ExamAttempt.niveau == niveau, ExamAttempt.submitted_at.isnot(None)).all()
        return etat_tentatives([
            {'started_at': a.started_at, 'submitted_at': a.submitted_at, 'passed': a.passed}
            for a in soumises])

    # ----- hub
    @app.route('/certification')
    @login_required
    def certification_hub():
        _expirer_ouvertes(current_user.id)
        certs = {(c.outil, c.niveau): c for c in Certificate.query.filter_by(user_id=current_user.id).all()}
        lignes = []
        for o, onom in OUTILS.items():
            niveaux = []
            for n, nnom in NIVEAUX.items():
                if not examen_disponible(o, n):
                    continue
                etat = _etat(current_user.id, o, n)
                niveaux.append({'code': n, 'nom': nnom, 'cert': certs.get((o, n)), 'etat': etat,
                                'acces': _acces(n)})
            lignes.append({'code': o, 'nom': onom, 'niveaux': niveaux})
        return render_template('certification_hub.html', lignes=lignes, regles=_regles())

    def _regles():
        return {'nb': NB_QUESTIONS, 'qcm': NB_QCM, 'ouvertes': NB_OUVERTES, 'duree': DUREE_MIN, 'seuil': NOTE_PASSAGE,
                'min_partie': MIN_PARTIE, 'poids': POIDS, 'essais': MAX_TENTATIVES, 'jours': BLOCAGE_JOURS}

    # ----- page d'un examen (règles + démarrage)
    @app.route('/certification/<outil>/<niveau>')
    @login_required
    def certification_course(outil, niveau):
        if not _valide(outil, niveau):
            abort(404)
        _expirer_ouvertes(current_user.id, outil, niveau)
        cert = Certificate.query.filter_by(user_id=current_user.id, outil=outil, niveau=niveau).first()
        ouverte = ExamAttempt.query.filter_by(user_id=current_user.id, outil=outil, niveau=niveau,
                                              submitted_at=None).first()
        historique = ExamAttempt.query.filter(
            ExamAttempt.user_id == current_user.id, ExamAttempt.outil == outil,
            ExamAttempt.niveau == niveau, ExamAttempt.submitted_at.isnot(None)
        ).order_by(ExamAttempt.submitted_at.desc()).all()
        return render_template('certification_course.html', outil=outil, outil_nom=OUTILS[outil],
                               niveau=niveau, niveau_nom=NIVEAUX[niveau], cert=cert, ouverte=ouverte,
                               etat=_etat(current_user.id, outil, niveau), acces=_acces(niveau),
                               historique=historique, regles=_regles(),
                               disponible=examen_disponible(outil, niveau), metiers=list(charger_metiers().values()))

    @app.route('/certification/<outil>/<niveau>/demarrer', methods=['POST'])
    @login_required
    def certification_start(outil, niveau):
        if not _valide(outil, niveau):
            abort(404)
        if not _acces(niveau):
            flash('Cet examen nécessite un abonnement Standard ou Premium.', 'warning')
            return redirect(url_for('subscription'))
        if Certificate.query.filter_by(user_id=current_user.id, outil=outil, niveau=niveau).first():
            flash('Vous avez déjà obtenu ce certificat.', 'info')
            return redirect(url_for('certification_course', outil=outil, niveau=niveau))
        if not examen_disponible(outil, niveau):
            flash('Cet examen n\'est pas encore disponible.', 'warning')
            return redirect(url_for('certification_hub'))
        metier = (request.form.get('metier') or '').strip()
        if metier not in charger_metiers():
            flash('Choisissez le métier sur lequel portera la partie pratique.', 'warning')
            return redirect(url_for('certification_course', outil=outil, niveau=niveau))
        _expirer_ouvertes(current_user.id, outil, niveau)
        ouverte = ExamAttempt.query.filter_by(user_id=current_user.id, outil=outil, niveau=niveau,
                                              submitted_at=None).first()
        if ouverte:
            return redirect(url_for('certification_exam', attempt_id=ouverte.id))
        etat = _etat(current_user.id, outil, niveau)
        if etat['bloque']:
            flash('Vous avez épuisé vos deux tentatives. Nouvelle tentative possible le '
                  + etat['bloque_jusqu_au'].strftime('%d/%m/%Y') + '.', 'warning')
            return redirect(url_for('certification_course', outil=outil, niveau=niveau))
        att = ExamAttempt(user_id=current_user.id, outil=outil, niveau=niveau, metier=metier,
                          tirage=json.dumps(tirer_examen(outil, niveau, metier)))
        db.session.add(att)
        db.session.commit()
        return redirect(url_for('certification_exam', attempt_id=att.id))

    def _ma_tentative(attempt_id):
        att = db.session.get(ExamAttempt, attempt_id)
        if not att or att.user_id != current_user.id:
            abort(404)
        return att

    @app.route('/certification/examen/<int:attempt_id>')
    @login_required
    def certification_exam(attempt_id):
        att = _ma_tentative(attempt_id)
        if att.submitted_at:
            return redirect(url_for('certification_result', attempt_id=att.id))
        reste = DUREE_MIN * 60 - int((datetime.utcnow() - att.started_at).total_seconds())
        if reste <= 0:
            _finaliser(att, _repons(att))
            flash('Le temps imparti est écoulé : l\'examen a été clôturé.', 'warning')
            return redirect(url_for('certification_result', attempt_id=att.id))
        tirage = _tirage(att)
        if att.outil == 'excel':
            metier = charger_metiers().get(att.metier)
            prat = charger_pratique(att.metier) if metier else {'regle': '', 'taches': []}
            taches = [{'i': i, 'enonce': prat['taches'][i]['enonce'], 'type': prat['taches'][i]['type']}
                      for i in tirage['pratique'] if i < len(prat['taches'])]
            par_id = {t['id']: t for t in charger_taches_xl(att.niveau)}
            ateliers = [{'id': i, 'enonce': par_id[i]['enonce'], 'verif': par_id[i]['verif'], 'vba': bool(par_id[i].get('vba'))}
                        for i in tirage.get('xl', []) if i in par_id]
            return render_template('certification_exam_excel.html', att=att, taches=taches, ateliers=ateliers,
                                   metier=metier, regle_pratique=prat.get('regle', ''), saved=_repons(att), reste=reste,
                                   outil_nom=OUTILS[att.outil], niveau_nom=NIVEAUX[att.niveau], regles=_regles())
        banque = {q['id']: q for q in charger_banque(att.outil, att.niveau)}
        questions = []
        for t in tirage['qcm']:
            q = banque[t['id']]
            questions.append({'id': q['id'], 'theme': q.get('theme', ''), 'question': q['question'],
                              'code': q.get('code', ''), 'options': [q['options'][i] for i in t['ordre']]})
        ob = {q['id']: q for q in charger_ouvertes(att.outil, att.niveau)}
        ouvertes = [{'id': i, 'theme': ob[i].get('theme', ''), 'question': ob[i]['question']} for i in tirage['ouvertes'] if i in ob]
        metier = charger_metiers().get(att.metier)
        prat = charger_pratique(att.metier) if metier else {'regle': '', 'taches': []}
        taches = [{'i': i, 'enonce': prat['taches'][i]['enonce'], 'type': prat['taches'][i]['type']} for i in tirage['pratique'] if i < len(prat['taches'])]
        return render_template('certification_exam.html', att=att, questions=questions, ouvertes=ouvertes,
                               taches=taches, metier=metier, regle_pratique=prat.get('regle', ''),
                               saved=_repons(att), reste=reste,
                               outil_nom=OUTILS[att.outil], niveau_nom=NIVEAUX[att.niveau],
                               regles=_regles())

    def _lire_reponses(att, form):
        t = _tirage(att)
        rep = {'q': {}, 'o': {}, 'p': {}, 'f': {}, 'x': {}, 'vba': ''}
        for x in t['qcm']:
            v = form.get('q_' + x['id'])
            if v is not None and v.isdigit() and int(v) < len(x['ordre']):
                rep['q'][x['id']] = int(v)
        for qid in t['ouvertes']:
            v = (form.get('o_' + qid) or '').strip()
            if v:
                rep['o'][qid] = v[:1500]
        for i in t['pratique']:
            v = (form.get('p_%d' % i) or '').strip()
            if v:
                rep['p'][str(i)] = v[:80]
            fm = (form.get('f_%d' % i) or '').strip()
            if fm:
                rep['f'][str(i)] = fm[:300]
        for tid in t.get('xl', []):
            if form.get('x_' + tid) == '1':
                rep['x'][tid] = True
        rep['vba'] = (form.get('vba') or '')[:6000]
        return rep

    @app.route('/certification/examen/<int:attempt_id>/sauvegarder', methods=['POST'])
    @login_required
    def certification_save(attempt_id):
        att = _ma_tentative(attempt_id)
        if att.submitted_at:
            return ('', 204)
        reste = DUREE_MIN * 60 - int((datetime.utcnow() - att.started_at).total_seconds())
        if reste < -60:
            return ('', 204)
        att.reponses = json.dumps(_lire_reponses(att, request.form), ensure_ascii=False)
        db.session.commit()
        return ('', 204)

    @app.route('/certification/examen/<int:attempt_id>/soumettre', methods=['POST'])
    @login_required
    def certification_submit(attempt_id):
        att = _ma_tentative(attempt_id)
        if att.submitted_at:
            return redirect(url_for('certification_result', attempt_id=att.id))
        reponses = _lire_reponses(att, request.form)
        # tolérance d'une minute pour la latence réseau
        _finaliser(att, reponses)
        return redirect(url_for('certification_result', attempt_id=att.id))

    @app.route('/certification/resultat/<int:attempt_id>')
    @login_required
    def certification_result(attempt_id):
        att = _ma_tentative(attempt_id)
        if not att.submitted_at:
            return redirect(url_for('certification_exam', attempt_id=att.id))
        cert = Certificate.query.filter_by(user_id=att.user_id, outil=att.outil, niveau=att.niveau).first()
        det = json.loads(att.details or '[]')
        if isinstance(det, list):
            det = {'qcm': det, 'ouvertes': [], 'pratique': []}
        scores = json.loads(att.scores) if att.scores else {'qcm': att.score, 'ouvertes': None, 'pratique': None}
        return render_template('certification_result.html', att=att, details=det['qcm'], det_o=det['ouvertes'],
                               det_p=det['pratique'], scores=scores, metier=charger_metiers().get(att.metier),
                               cert=cert, etat=_etat(att.user_id, att.outil, att.niveau),
                               outil_nom=OUTILS[att.outil], niveau_nom=NIVEAUX[att.niveau],
                               regles=_regles())

    # ----- certificat
    @app.route('/certificat/<code>/telecharger')
    @login_required
    def certificat_download(code):
        cert = Certificate.query.filter_by(code=code).first_or_404()
        if cert.user_id != current_user.id and not current_user.is_admin:
            abort(404)
        if not cert.est_paye and not current_user.is_admin:
            flash('Le certificat sera disponible après confirmation du paiement.', 'warning')
            return redirect(url_for('certificat_paiement', code=cert.code))
        url_verif = url_for('certificat_verify', code=cert.code, _external=True)
        pdf = generer_pdf(cert.holder_name, OUTILS[cert.outil], NIVEAUX[cert.niveau], cert.score,
                          cert.issued_at, cert.code, url_verif)
        return send_file(pdf, mimetype='application/pdf', as_attachment=True,
                         download_name=f'certificat_dataecon_{cert.outil}_{cert.niveau}.pdf')

    def _params_paiement(cert):
        return dict(cert=cert, outil_nom=OUTILS[cert.outil], niveau_nom=NIVEAUX[cert.niveau],
                    prix_usd=PRIX_USD, prix_xof=PRIX_XOF,
                    wave_lien=f"{WAVE_LIEN.rstrip('/')}/?amount={PRIX_XOF}")

    @app.route('/certificat/<code>/paiement', methods=['GET', 'POST'])
    @login_required
    def certificat_paiement(code):
        cert = Certificate.query.filter_by(code=code).first_or_404()
        if cert.user_id != current_user.id:
            abort(404)
        if cert.est_paye:
            return redirect(url_for('certificat_download', code=cert.code))
        if request.method == 'POST':
            ref = (request.form.get('wave_ref') or '').strip()[:80]
            tel = (request.form.get('wave_tel') or '').strip()[:30]
            if len(ref) < 4 or len(tel) < 8:
                flash("Indiquez l'identifiant de la transaction Wave et le numéro utilisé pour le paiement.", 'danger')
            else:
                cert.wave_ref, cert.wave_tel = ref, tel
                cert.paiement = 'en_verification'
                cert.paiement_declare_at = datetime.utcnow()
                db.session.commit()
                if notify:
                    try:
                        from markupsafe import escape
                        notify(to_email='dataeconci@gmail.com', to_name='Admin DataEcon',
                               subject=f'Paiement de certificat à vérifier : {OUTILS[cert.outil]} {NIVEAUX[cert.niveau]} - {current_user.username}',
                               html_content=f"""<h3>Paiement de certificat déclaré</h3>
                               <p><strong>Utilisateur :</strong> {escape(current_user.username)} ({escape(current_user.email)})</p>
                               <p><strong>Certificat :</strong> {OUTILS[cert.outil]} - {NIVEAUX[cert.niveau]} (code {cert.code})</p>
                               <p><strong>Montant attendu :</strong> {PRIX_XOF} FCFA (soit {PRIX_USD:g} USD)</p>
                               <p><strong>Référence Wave :</strong> {escape(ref)} | <strong>Téléphone :</strong> {escape(tel)}</p>
                               <p>Vérifiez la réception sur votre compte Wave, puis validez depuis Administration, Paiements des certificats.</p>""")
                    except Exception as e:
                        print(f'Notification paiement certificat : {e}', flush=True)
                flash("Paiement déclaré. Le certificat sera débloqué après vérification par l'administrateur.", 'success')
                return redirect(url_for('certificat_paiement', code=cert.code))
        return render_template('certification_paiement.html', **_params_paiement(cert))

    @app.route('/admin/certificats-paiements')
    @login_required
    def admin_certificats_paiements():
        if not current_user.is_admin:
            abort(403)
        certs = Certificate.query.filter(Certificate.paiement != 'paye').order_by(Certificate.issued_at.desc()).all()
        deja = Certificate.query.filter_by(paiement='paye').order_by(Certificate.paye_at.desc()).limit(30).all()
        noms = {u.id: u.username for u in User.query.filter(User.id.in_({c.user_id for c in certs + deja})).all()} if (certs or deja) else {}
        return render_template('admin_certificats_paiements.html', certs=certs, deja=deja, noms=noms,
                               outils=OUTILS, niveaux=NIVEAUX, prix_xof=PRIX_XOF, prix_usd=PRIX_USD)

    @app.route('/admin/certificat/<int:cert_id>/valider-paiement', methods=['POST'])
    @login_required
    def admin_certificat_valider(cert_id):
        if not current_user.is_admin:
            abort(403)
        cert = db.session.get(Certificate, cert_id) or abort(404)
        cert.paiement = 'paye'
        cert.paye_at = datetime.utcnow()
        db.session.commit()
        flash(f'Paiement validé : certificat {cert.code} débloqué.', 'success')
        return redirect(url_for('admin_certificats_paiements'))

    @app.route('/certificat/verifier', methods=['GET', 'POST'])
    @app.route('/certificat/verifier/<code>')
    def certificat_verify(code=None):
        if request.method == 'POST':
            code = (request.form.get('code') or '').strip().upper()
            return redirect(url_for('certificat_verify', code=code)) if code else redirect(url_for('certificat_verify'))
        cert = None
        if code:
            cert = Certificate.query.filter_by(code=code.strip().upper()).first()
            if cert is not None and not cert.est_paye:
                cert = None
        return render_template('certification_verify.html', code=code, cert=cert,
                               outils=OUTILS, niveaux=NIVEAUX)

    return ExamAttempt, Certificate
