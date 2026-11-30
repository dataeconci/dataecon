"""Tableau de bord administrateur : utilisateurs, entreprises, abonnements, certificats, demandes."""
import csv
import io
from collections import Counter, OrderedDict
from datetime import datetime, timedelta
from functools import wraps

from flask import render_template, request, jsonify, abort, Response
from flask_login import login_required, current_user


def init_admin_dash(app, db, User, DemandePaiement, Candidature, Certificate, ent):
    Org = ent['Organization']
    FormResponse = ent['FormResponse']
    ServiceRequest = ent['ServiceRequest']
    Message = ent['Message']

    def admin_only(f):
        @wraps(f)
        @login_required
        def w(*a, **k):
            if not current_user.is_admin:
                abort(403)
            return f(*a, **k)
        return w

    def _period():
        try:
            d = int(request.args.get('days', 30))
        except ValueError:
            d = 30
        d = d if d in (7, 30, 90, 365, 0) else 30
        since = datetime.utcnow() - timedelta(days=d) if d else None
        return d, since

    def _bucket(dt, monthly):
        return dt.strftime('%Y-%m') if monthly else dt.strftime('%Y-%m-%d')

    def _axis(days, monthly):
        now = datetime.utcnow()
        keys = []
        if monthly:
            n = 12 if days else 24
            y, m = now.year, now.month
            for _ in range(n):
                keys.append('%04d-%02d' % (y, m))
                m -= 1
                if m == 0:
                    y, m = y - 1, 12
            keys.reverse()
        else:
            for i in range(days - 1, -1, -1):
                keys.append((now - timedelta(days=i)).strftime('%Y-%m-%d'))
        return keys

    def _series(dates, keys, monthly):
        c = Counter(_bucket(d, monthly) for d in dates if d)
        return [c.get(k, 0) for k in keys]

    def _in(col, since):
        return col >= since if since is not None else col.isnot(None)

    PLAN_PRIX = {'standard': 5000, 'premium': 15000}

    @app.route('/admin/tableau-de-bord')
    @admin_only
    def admin_dashboard():
        return render_template('admin_dashboard.html')

    @app.route('/admin/api/stats')
    @admin_only
    def admin_api_stats():
        days, since = _period()
        now = datetime.utcnow()
        monthly = days == 0 or days > 90
        keys = _axis(days, monthly)
        users_all = User.query.count()
        orgs_all = Org.query.count()

        u_period = User.query.filter(_in(User.created_at, since)) if since else User.query
        new_users = u_period.count()
        new_part = u_period.filter(db.or_(User.account_type == 'particulier', User.account_type.is_(None))).count()
        new_ent = u_period.filter(User.account_type == 'entreprise').count()
        orgs_new = Org.query.filter(_in(Org.created_at, since)).count() if since else orgs_all

        levels = Counter((r[0] or 'free') for r in User.query.with_entities(User.subscription_level).all())
        actifs = User.query.filter(User.is_subscription_active.is_(True)).count()
        expire7 = User.query.filter(User.subscription_expires_at.isnot(None),
                                    User.subscription_expires_at >= now,
                                    User.subscription_expires_at <= now + timedelta(days=7)).count()
        confirmed = User.query.filter(User.email_confirmed.is_(True)).count()

        demandes = DemandePaiement.query.filter(_in(DemandePaiement.date_demande, since)).all() if since else DemandePaiement.query.all()
        dem_valid = [d for d in demandes if d.statut == 'Validée']
        dem_wait = DemandePaiement.query.filter_by(statut='En attente').count()
        rev_abo = sum(d.montant or 0 for d in dem_valid)

        certs = Certificate.query.filter(_in(Certificate.issued_at, since)).all() if since else Certificate.query.all()
        certs_paid = [c for c in certs if c.paiement == 'paye']
        certs_verif = Certificate.query.filter_by(paiement='en_verification').count()
        try:
            prix_cert = app.jinja_env.globals.get('CERT_PRIX_XOF', 3000)
        except Exception:
            prix_cert = 3000
        rev_cert = len(certs_paid) * int(prix_cert)

        reqs = ServiceRequest.query.filter(_in(ServiceRequest.created_at, since)).all() if since else ServiceRequest.query.all()
        reqs_open = ServiceRequest.query.filter(ServiceRequest.status.in_(['nouvelle', 'en_cours'])).count()
        responses = FormResponse.query.count()
        cands_wait = Candidature.query.filter_by(statut='En attente').count()

        # séries temporelles
        us = User.query.filter(_in(User.created_at, since)).with_entities(User.created_at, User.account_type).all() if since else \
            User.query.with_entities(User.created_at, User.account_type).all()
        part_dates = [r[0] for r in us if (r[1] or 'particulier') != 'entreprise']
        ent_dates = [r[0] for r in us if r[1] == 'entreprise']
        series = OrderedDict([
            ('labels', keys),
            ('particuliers', _series(part_dates, keys, monthly)),
            ('entreprises', _series(ent_dates, keys, monthly)),
            ('revenus', _rev_series(dem_valid, certs_paid, keys, monthly, int(prix_cert))),
            ('certificats', _series([c.issued_at for c in certs], keys, monthly)),
            ('demandes', _series([r.created_at for r in reqs], keys, monthly)),
        ])

        orgs = Org.query.all()
        sect = Counter((o.sector or 'Non précisé') for o in orgs)
        taille = Counter((o.size or '?').upper() for o in orgs)
        pays = Counter((o.country or 'Non précisé') for o in orgs)
        objectifs = Counter()
        for o in orgs:
            for lab in o.objectifs():
                objectifs[lab] += 1
        kinds = Counter(r.kind for r in reqs)
        statuts = Counter(r.status for r in ServiceRequest.query.all())

        return jsonify({
            'days': days, 'generated': now.strftime('%d/%m/%Y %H:%M'),
            'kpis': {
                'users_total': users_all, 'users_new': new_users, 'part_new': new_part, 'ent_new': new_ent,
                'orgs_total': orgs_all, 'orgs_new': orgs_new,
                'confirmed': confirmed, 'confirm_rate': round(100 * confirmed / users_all) if users_all else 0,
                'abo_actifs': actifs, 'abo_expire7': expire7, 'dem_wait': dem_wait,
                'rev_abo': rev_abo, 'rev_cert': rev_cert, 'rev_total': rev_abo + rev_cert,
                'certs': len(certs), 'certs_paid': len(certs_paid), 'certs_verif': certs_verif,
                'reqs': len(reqs), 'reqs_open': reqs_open, 'responses': responses, 'cands_wait': cands_wait,
            },
            'series': series,
            'repartition': {
                'abonnements': _pairs(levels), 'secteurs': _pairs(sect, 8), 'tailles': _pairs(taille),
                'pays': _pairs(pays, 8), 'objectifs': _pairs(objectifs), 'services': _pairs(kinds),
                'statuts_demandes': _pairs(statuts),
                'types_comptes': [['Particuliers', max(users_all - User.query.filter_by(account_type='entreprise').count(), 0)],
                                  ['Entreprises', User.query.filter_by(account_type='entreprise').count()]],
            },
        })

    def _rev_series(dem_valid, certs_paid, keys, monthly, prix):
        c = Counter()
        for d in dem_valid:
            if d.date_demande:
                c[_bucket(d.date_demande, monthly)] += d.montant or 0
        for x in certs_paid:
            ref = x.paye_at or x.issued_at
            if ref:
                c[_bucket(ref, monthly)] += prix
        return [c.get(k, 0) for k in keys]

    def _pairs(counter, top=None):
        items = sorted(counter.items(), key=lambda kv: -kv[1])
        if top:
            items = items[:top]
        return [[k, v] for k, v in items]

    # ---------- listes (tableaux interactifs et export) ----------
    def _fmt(d):
        return d.strftime('%d/%m/%Y') if d else ''

    def _table(kind, q, since):
        q = (q or '').strip().lower()
        if kind == 'users':
            cols = ['Utilisateur', 'E-mail', 'Type', 'Entreprise', 'Abonnement', 'Expire le', 'E-mail confirmé', 'Inscrit le']
            names = {o.id: o.name for o in Org.query.all()}
            qs = User.query.order_by(User.created_at.desc())
            if since:
                qs = qs.filter(User.created_at >= since)
            rows = [[u.username, u.email, (u.account_type or 'particulier'), names.get(u.org_id, ''),
                     u.subscription_level or 'free', _fmt(u.subscription_expires_at),
                     'oui' if u.email_confirmed else 'non', _fmt(u.created_at)] for u in qs.limit(5000).all()]
        elif kind == 'orgs':
            cols = ['Entreprise', 'Domaine', 'Taille', 'Ville', 'Pays', 'Objectifs', 'Membres', 'Demandes ouvertes', 'Inscrite le']
            rows = []
            for o in Org.query.order_by(Org.created_at.desc()).all():
                if since and o.created_at and o.created_at < since:
                    continue
                rows.append([o.name, o.sector or '', (o.size or '').upper(), o.city or '', o.country or '', ', '.join(o.objectifs()),
                             User.query.filter_by(org_id=o.id).count(),
                             ServiceRequest.query.filter(ServiceRequest.org_id == o.id, ServiceRequest.status.in_(['nouvelle', 'en_cours'])).count(),
                             _fmt(o.created_at)])
        elif kind == 'abos':
            cols = ['Date', 'Utilisateur', 'Plan', 'Montant (FCFA)', 'Statut']
            qs = DemandePaiement.query.order_by(DemandePaiement.date_demande.desc())
            if since:
                qs = qs.filter(DemandePaiement.date_demande >= since)
            rows = [[_fmt(d.date_demande), d.username, d.plan_demande, d.montant, d.statut] for d in qs.limit(5000).all()]
        elif kind == 'certs':
            cols = ['Délivré le', 'Titulaire', 'Outil', 'Niveau', 'Score', 'Paiement', 'Code']
            qs = Certificate.query.order_by(Certificate.issued_at.desc())
            if since:
                qs = qs.filter(Certificate.issued_at >= since)
            rows = [[_fmt(c.issued_at), c.holder_name, c.outil, c.niveau, round(c.score or 0), c.paiement, c.code] for c in qs.limit(5000).all()]
        elif kind == 'demandes':
            cols = ['Date', 'Entreprise', 'Type', 'Titre', 'Statut']
            names = {o.id: o.name for o in Org.query.all()}
            qs = ServiceRequest.query.order_by(ServiceRequest.created_at.desc())
            if since:
                qs = qs.filter(ServiceRequest.created_at >= since)
            rows = [[_fmt(r.created_at), names.get(r.org_id, ''), r.kind, r.title, r.status] for r in qs.limit(5000).all()]
        else:
            abort(404)
        if q:
            rows = [r for r in rows if q in ' '.join(str(x) for x in r).lower()]
        return cols, rows

    @app.route('/admin/api/liste')
    @admin_only
    def admin_api_list():
        days, since = _period()
        cols, rows = _table(request.args.get('kind', 'users'), request.args.get('q'), since)
        return jsonify({'cols': cols, 'rows': rows[:1000], 'total': len(rows)})

    @app.route('/admin/api/export.csv')
    @admin_only
    def admin_api_export():
        days, since = _period()
        kind = request.args.get('kind', 'users')
        cols, rows = _table(kind, request.args.get('q'), since)
        buf = io.StringIO()
        w = csv.writer(buf, delimiter=';')
        w.writerow(cols)
        for r in rows:
            w.writerow([('\'' + str(x) if str(x)[:1] in '=+-@' else x) for x in r])
        return Response('﻿' + buf.getvalue(), mimetype='text/csv',
                        headers={'Content-Disposition': 'attachment; filename=dataecon_%s.csv' % kind})
