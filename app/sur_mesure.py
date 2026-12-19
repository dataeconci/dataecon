"""Formation sur mesure : un particulier demande une formation en ligne selon son temps libre,
l'administrateur du site propose un créneau (date, heure, lien de visioconférence) et suit la demande."""
import json
import re
from datetime import datetime, date
from functools import wraps
from html import escape

from flask import render_template, request, redirect, url_for, abort, flash
from flask_login import login_required, current_user

JOURS = [('lun', 'Lundi'), ('mar', 'Mardi'), ('mer', 'Mercredi'), ('jeu', 'Jeudi'), ('ven', 'Vendredi'), ('sam', 'Samedi'), ('dim', 'Dimanche')]
CRENEAUX = [('matin', 'Matin', '8 h - 12 h'), ('apres', 'Après-midi', '12 h - 17 h'), ('soir', 'Soir', '17 h - 21 h')]
SUJETS = ['Python', 'R et RStudio', 'SQL', 'Excel et VBA', 'Tableau', 'Power BI', 'SmartPLS (PLS-SEM)', 'Statistique et économétrie',
          'Séries temporelles et prévision', 'Données de panel', 'Rédaction du mémoire ou de la thèse (volet quantitatif)', 'Autre sujet']
NIVEAUX = ['Débutant', 'Intermédiaire', 'Avancé']
FORMATS = [('individuel', 'Individuel (vous seul avec le formateur)'), ('petit_groupe', 'Petit groupe (2 à 5 personnes)')]
PLATEFORMES = ['Google Meet', 'Zoom', 'WhatsApp (appel vidéo)', 'Peu importe']
SEANCES = [60, 90, 120]
TYPES = [('formation', 'Formation sur mesure', 'Apprendre un outil ou une méthode à votre rythme.'),
         ('analyse', 'Analyse et suivi de mes données', 'Un accompagnement pour analyser vos données et suivre l\'avancement de votre projet.'),
         ('les_deux', 'Formation et suivi de mes données', 'Apprendre tout en faisant avancer votre propre analyse.')]
SUJET_ANALYSE = 'Analyse et suivi de mes données'
STATUTS = [('attente', 'En attente', 'secondary'), ('proposee', 'Créneau proposé', 'warning'), ('confirmee', 'Confirmée', 'success'),
           ('refusee', 'Refusée', 'danger'), ('terminee', 'Terminée', 'primary'), ('annulee', 'Annulée', 'dark')]
ACTIFS = ('attente', 'proposee', 'confirmee')
MAX_ACTIVES = 3
NOM_ADMIN = 'Administrateur du site'


def _label_statut(code):
    for c, l, _b in STATUTS:
        if c == code:
            return l
    return code


def _badge(code):
    for c, _l, b in STATUTS:
        if c == code:
            return b
    return 'secondary'


def init_sur_mesure(app, db, User, notify=None, admin_email='dataeconci@gmail.com'):
    class FormationDemande(db.Model):
        __tablename__ = 'formation_demande'
        id = db.Column(db.Integer, primary_key=True)
        user_id = db.Column(db.Integer, db.ForeignKey('user.id'), index=True, nullable=False)
        sujet = db.Column(db.String(120), nullable=False)
        niveau = db.Column(db.String(20))
        objectif = db.Column(db.Text)
        format = db.Column(db.String(20), default='individuel')
        seance_min = db.Column(db.Integer, default=90)
        par_semaine = db.Column(db.Integer, default=1)
        dispos = db.Column(db.Text, default='[]')
        debut = db.Column(db.Date)
        plateforme = db.Column(db.String(40))
        contact = db.Column(db.String(40))
        message = db.Column(db.Text)
        statut = db.Column(db.String(12), default='attente', index=True)
        cree_le = db.Column(db.DateTime, default=datetime.utcnow)
        maj_le = db.Column(db.DateTime, default=datetime.utcnow)
        rdv = db.Column(db.DateTime)
        lien = db.Column(db.String(300))
        reponse = db.Column(db.Text)
        type_service = db.Column(db.String(12), default='formation')
        donnees_desc = db.Column(db.Text)
        confid_le = db.Column(db.DateTime)
        user = db.relationship(User, backref='demandes_formation')

        @property
        def liste_dispos(self):
            try:
                return json.loads(self.dispos or '[]')
            except ValueError:
                return []

        @property
        def type_libelle(self):
            for c, l, _d in TYPES:
                if c == (self.type_service or 'formation'):
                    return l
            return 'Formation sur mesure'

        @property
        def libelle(self):
            return _label_statut(self.statut)

        @property
        def badge(self):
            return _badge(self.statut)

    with app.app_context():
        try:
            db.create_all()
            # ajout des colonnes introduites après la première mise en ligne (base déjà existante)
            from sqlalchemy import inspect, text
            cols = {c['name'] for c in inspect(db.engine).get_columns('formation_demande')}
            for nom, ddl in (('type_service', "VARCHAR(12) DEFAULT 'formation'"), ('donnees_desc', 'TEXT'), ('confid_le', 'TIMESTAMP')):
                if nom not in cols:
                    db.session.execute(text('ALTER TABLE formation_demande ADD COLUMN %s %s' % (nom, ddl)))
            db.session.commit()
        except Exception as e:
            db.session.rollback()
            print('Formation sur mesure : création de la table impossible : %s' % e, flush=True)

    def admin_only(f):
        @wraps(f)
        @login_required
        def w(*a, **k):
            if not current_user.is_admin:
                abort(403)
            return f(*a, **k)
        return w

    def _mail(to, nom, sujet, corps_html):
        if not notify or not to:
            return
        try:
            notify(to, nom or '', sujet, '<div style="font-family:Arial,sans-serif;font-size:15px;color:#16263a;line-height:1.6">%s'
                   '<p style="margin-top:24px;color:#5b6b7e">DataEcon.Ci</p></div>' % corps_html)
        except Exception as e:
            print('Formation sur mesure : e-mail non envoyé : %s' % e, flush=True)

    def _nom(u):
        return ('%s %s' % (u.first_name or '', u.last_name or '')).strip() or u.username

    def _txt(champ, n):
        return re.sub(r'[ \t]+', ' ', (request.form.get(champ) or '').strip())[:n]

    def _resume_dispos(liste):
        par = {}
        for k in liste:
            j, _, c = k.partition('-')
            par.setdefault(j, []).append(c)
        noms_j, noms_c = dict(JOURS), {c: l for c, l, _h in CRENEAUX}
        return '; '.join('%s : %s' % (noms_j[j], ', '.join(noms_c[c].lower() for c in par[j])) for j, _l in JOURS if j in par)

    @app.context_processor
    def _ctx_sm():
        n = 0
        try:
            if current_user.is_authenticated and current_user.is_admin:
                n = FormationDemande.query.filter_by(statut='attente').count()
        except Exception:
            db.session.rollback()
        return {'sm_en_attente': n, 'NOM_ADMIN_SITE': NOM_ADMIN}

    @app.route('/formation-sur-mesure', methods=['GET', 'POST'])
    def sur_mesure():
        mes = []
        if current_user.is_authenticated:
            mes = (FormationDemande.query.filter_by(user_id=current_user.id)
                   .order_by(FormationDemande.cree_le.desc()).all())
        form = {}
        if request.method == 'POST':
            if not current_user.is_authenticated:
                return redirect(url_for('login', next=url_for('sur_mesure')))
            ip = request.headers.get('X-Forwarded-For', request.remote_addr or '').split(',')[0].strip()
            app.config['sec_hit']('surmesure', ip)
            if app.config['sec_limited']('surmesure', ip, 15, 15):
                flash('Trop de tentatives. Réessayez dans 15 minutes.', 'danger')
                return redirect(url_for('sur_mesure'))
            form = request.form
            type_s = request.form.get('type_service')
            type_s = type_s if type_s in dict((c, l) for c, l, _d in TYPES) else 'formation'
            sujet = _txt('sujet', 120)
            autre = _txt('sujet_autre', 100)
            if sujet == 'Autre sujet' and autre:
                sujet = 'Autre : ' + autre
            dispos = [d for d in request.form.getlist('dispo')
                      if re.fullmatch(r'(lun|mar|mer|jeu|ven|sam|dim)-(matin|apres|soir)', d)]
            erreurs = []
            if type_s == 'analyse' and not sujet:
                sujet = SUJET_ANALYSE
            if not sujet or not (sujet in SUJETS or sujet == SUJET_ANALYSE or sujet.startswith('Autre : ')):
                erreurs.append('Choisissez le sujet de la formation.')
            donnees = _txt('donnees_desc', 1200)
            if type_s in ('analyse', 'les_deux') and len(donnees) < 15:
                erreurs.append('Décrivez vos données (nature, taille approximative, logiciel utilisé, étape du projet).')
            if request.form.get('confidentialite') != '1':
                erreurs.append('Veuillez lire et accepter l\'engagement de confidentialité.')
            if not dispos:
                erreurs.append('Cochez au moins un créneau de disponibilité.')
            objectif = _txt('objectif', 1200)
            if len(objectif) < 15:
                erreurs.append('Décrivez votre objectif en quelques phrases (15 caractères au minimum).')
            niveau = request.form.get('niveau')
            niveau = niveau if niveau in NIVEAUX else 'Débutant'
            fmt = request.form.get('format') if request.form.get('format') in dict(FORMATS) else 'individuel'
            try:
                seance = int(request.form.get('seance', 90))
                par_sem = int(request.form.get('par_semaine', 1))
            except ValueError:
                seance, par_sem = 90, 1
            seance = seance if seance in SEANCES else 90
            par_sem = min(max(par_sem, 1), 5)
            debut = None
            if request.form.get('debut'):
                try:
                    debut = datetime.strptime(request.form['debut'], '%Y-%m-%d').date()
                    if debut < date.today():
                        erreurs.append('La date de début souhaitée ne peut pas être dans le passé.')
                except ValueError:
                    erreurs.append('Date de début invalide.')
            contact = re.sub(r'[^\d+ ]', '', request.form.get('contact', ''))[:25].strip()
            if len(re.sub(r'\D', '', contact)) < 8:
                erreurs.append('Indiquez un numéro WhatsApp ou téléphone valide (avec l\'indicatif, par exemple +225).')
            plat = request.form.get('plateforme') if request.form.get('plateforme') in PLATEFORMES else 'Peu importe'
            actives = FormationDemande.query.filter(FormationDemande.user_id == current_user.id,
                                                    FormationDemande.statut.in_(ACTIFS)).count()
            if actives >= MAX_ACTIVES:
                erreurs.append('Vous avez déjà %d demandes en cours. Attendez leur traitement ou annulez-en une.' % MAX_ACTIVES)
            if erreurs:
                for e in erreurs:
                    flash(e, 'danger')
                return render_template('sur_mesure.html', **_ctx(mes, form, dispos))
            d = FormationDemande(user_id=current_user.id, sujet=sujet, niveau=niveau, objectif=objectif, format=fmt,
                                 seance_min=seance, par_semaine=par_sem, dispos=json.dumps(sorted(dispos)), debut=debut,
                                 plateforme=plat, contact=contact, message=_txt('message', 800),
                                 type_service=type_s, donnees_desc=donnees if type_s != 'formation' else None,
                                 confid_le=datetime.utcnow())
            db.session.add(d)
            db.session.commit()
            _mail(admin_email, NOM_ADMIN, 'Nouvelle demande de formation sur mesure : %s' % sujet,
                  '<p>Une nouvelle demande de formation sur mesure a été déposée.</p><ul>'
                  '<li><b>Demandeur :</b> %s (%s)</li><li><b>Type :</b> %s</li><li><b>Sujet :</b> %s - %s</li><li><b>Format :</b> %s, séances de %d min, %d par semaine</li>'
                  '<li><b>Disponibilités :</b> %s</li><li><b>Contact :</b> %s</li></ul><p>Traitez-la depuis le menu Administrateur du site, '
                  'rubrique « Demandes de formation ».</p>' % (
                      escape(_nom(current_user)), escape(current_user.email or ''), escape(d.type_libelle), escape(sujet), escape(niveau),
                      escape(dict(FORMATS)[fmt]), seance, par_sem, escape(_resume_dispos(dispos)), escape(contact)))
            flash('Votre demande a bien été enregistrée. L\'Administrateur du site vous répondra avec une proposition de créneau.', 'success')
            return redirect(url_for('sur_mesure'))
        return render_template('sur_mesure.html', **_ctx(mes, form, []))

    def _ctx(mes, form, dispos):
        return dict(mes=mes, form=form, coches=set(dispos), JOURS=JOURS, CRENEAUX=CRENEAUX, SUJETS=SUJETS, NIVEAUX=NIVEAUX,
                    FORMATS=FORMATS, TYPES=TYPES, SUJET_ANALYSE=SUJET_ANALYSE, PLATEFORMES=PLATEFORMES, SEANCES=SEANCES, resume=_resume_dispos, aujourdhui=date.today().isoformat(),
                    max_actives=MAX_ACTIVES)

    @app.route('/formation-sur-mesure/<int:did>/<action>', methods=['POST'])
    @login_required
    def sur_mesure_action(did, action):
        d = FormationDemande.query.get_or_404(did)
        if d.user_id != current_user.id:
            abort(403)
        if action == 'accepter' and d.statut == 'proposee':
            d.statut = 'confirmee'
            flash('Créneau confirmé. Vous recevrez un rappel de la part de l\'Administrateur du site.', 'success')
            _mail(admin_email, NOM_ADMIN, 'Créneau accepté : %s' % d.sujet,
                  '<p>%s a accepté le créneau proposé pour la formation « %s ».</p>' % (escape(_nom(d.user)), escape(d.sujet)))
        elif action == 'autre' and d.statut == 'proposee':
            d.statut = 'attente'
            d.reponse = ((d.reponse or '') + '\n[Le demandeur souhaite un autre créneau]').strip()
            flash('Votre demande est de nouveau en attente : un autre créneau vous sera proposé.', 'info')
        elif action == 'supprimer':
            db.session.delete(d)
            db.session.commit()
            flash('Votre demande et les informations associées ont été supprimées définitivement.', 'success')
            return redirect(url_for('sur_mesure'))
        elif action == 'annuler' and d.statut in ACTIFS:
            d.statut = 'annulee'
            flash('Demande annulée.', 'info')
        else:
            abort(400)
        d.maj_le = datetime.utcnow()
        db.session.commit()
        return redirect(url_for('sur_mesure'))

    # ------------------------------------------------------------------ administrateur du site
    @app.route('/admin/formations-sur-mesure')
    @admin_only
    def admin_sur_mesure():
        filtre = request.args.get('statut', 'actives')
        q = FormationDemande.query
        if filtre == 'actives':
            q = q.filter(FormationDemande.statut.in_(ACTIFS))
        elif filtre in dict((c, l) for c, l, _b in STATUTS):
            q = q.filter_by(statut=filtre)
        lignes = q.order_by(FormationDemande.cree_le.desc()).limit(300).all()
        comptes = {c: FormationDemande.query.filter_by(statut=c).count() for c, _l, _b in STATUTS}
        return render_template('admin_sur_mesure.html', lignes=lignes, filtre=filtre, comptes=comptes, STATUTS=STATUTS,
                               resume=_resume_dispos)

    @app.route('/admin/formations-sur-mesure/<int:did>', methods=['GET', 'POST'])
    @admin_only
    def admin_sur_mesure_detail(did):
        d = FormationDemande.query.get_or_404(did)
        if request.method == 'POST':
            statut = request.form.get('statut')
            if statut not in dict((c, l) for c, l, _b in STATUTS):
                abort(400)
            ancien, ancien_rdv = d.statut, d.rdv
            rdv = None
            if request.form.get('rdv_date'):
                try:
                    rdv = datetime.strptime('%s %s' % (request.form['rdv_date'], request.form.get('rdv_heure') or '18:00'), '%Y-%m-%d %H:%M')
                except ValueError:
                    flash('Date ou heure du rendez-vous invalide.', 'danger')
                    return redirect(url_for('admin_sur_mesure_detail', did=d.id))
            lien = (request.form.get('lien') or '').strip()[:300]
            if lien and not re.match(r'^https?://', lien):
                flash('Le lien de visioconférence doit commencer par http:// ou https://.', 'danger')
                return redirect(url_for('admin_sur_mesure_detail', did=d.id))
            if statut == 'proposee' and not rdv:
                flash('Indiquez la date et l\'heure du créneau proposé.', 'danger')
                return redirect(url_for('admin_sur_mesure_detail', did=d.id))
            d.statut, d.rdv, d.lien = statut, rdv, lien
            d.reponse = (request.form.get('reponse') or '').strip()[:1500]
            d.maj_le = datetime.utcnow()
            db.session.commit()
            if (statut != ancien or rdv != ancien_rdv) and statut != 'attente':
                quand = rdv.strftime('%d/%m/%Y à %H h %M') + ' (heure d\'Abidjan)' if rdv else ''
                lignes = {
                    'proposee': '<p>Nous vous proposons le créneau suivant : <b>%s</b>.</p>' % escape(quand),
                    'confirmee': '<p>Votre formation est confirmée : <b>%s</b>.</p>' % escape(quand),
                    'refusee': '<p>Nous ne pouvons pas donner suite à votre demande pour le moment.</p>',
                    'terminee': '<p>Votre formation est marquée comme terminée. Merci de votre confiance.</p>',
                    'annulee': '<p>Votre demande a été annulée.</p>'}.get(statut, '')
                corps = '<p>Bonjour %s,</p><p>Votre demande de formation sur mesure « %s » a été mise à jour par l\'%s.</p>%s' % (
                    escape(_nom(d.user)), escape(d.sujet), NOM_ADMIN, lignes)
                if lien and statut in ('proposee', 'confirmee'):
                    corps += '<p>Lien de la séance : <a href="%s">%s</a></p>' % (escape(lien, True), escape(lien))
                if d.reponse:
                    corps += '<p><b>Message de l\'Administrateur du site :</b><br>%s</p>' % escape(d.reponse).replace('\n', '<br>')
                if statut == 'proposee':
                    corps += '<p>Connectez-vous à DataEcon.Ci, onglet « Formation sur mesure », pour accepter ce créneau ou en demander un autre.</p>'
                _mail(d.user.email, _nom(d.user), 'Votre formation sur mesure : %s' % d.libelle.lower(), corps)
            flash('Demande mise à jour.', 'success')
            return redirect(url_for('admin_sur_mesure_detail', did=d.id))
        return render_template('admin_sur_mesure_detail.html', d=d, JOURS=JOURS, TYPES=TYPES, CRENEAUX=CRENEAUX, STATUTS=STATUTS,
                               coches=set(d.liste_dispos), resume=_resume_dispos, FORMATS=dict(FORMATS))

    return FormationDemande
