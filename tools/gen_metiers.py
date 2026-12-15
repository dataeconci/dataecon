# -*- coding: utf-8 -*-
"""Génère les jeux de données par métier (>= 5000 observations, graine fixe) et le catalogue.
Sortie : app/static/data/metier_<code>.csv  et  app/data/metiers.json (sans réponses)
Les tâches pratiques et leurs réponses sont produites par gen_pratique.py."""
import json, os
import numpy as np, pandas as pd

ROOT = os.path.join(os.path.dirname(__file__), '..', 'app')
OUT = os.path.join(ROOT, 'static', 'data')
REG = ['Abidjan', 'Bouaké', 'Daloa', 'Korhogo', 'San-Pédro', 'Man', 'Yamoussoukro', 'Abengourou', 'Gagnoa', 'Odienné']
rng = np.random.default_rng(20261202)


def nan_inject(s, p):
    s = s.copy().astype(object) if s.dtype == object else s.astype(float)
    m = rng.random(len(s)) < p
    s[m] = np.nan
    return s


def add_dups(df, p):
    d = df.sample(frac=p, random_state=7)
    return pd.concat([df, d], ignore_index=True).sample(frac=1, random_state=9).reset_index(drop=True)


def commerce(n=8000):
    dates = pd.to_datetime('2022-01-01') + pd.to_timedelta(rng.integers(0, 1095, n), unit='D')
    cat = rng.choice(['Alimentaire', 'Boissons', 'Hygiène', 'Électronique', 'Vêtements', 'Maison'], n, p=[.32, .18, .14, .12, .14, .10])
    base = {'Alimentaire': 1800, 'Boissons': 900, 'Hygiène': 1500, 'Électronique': 38000, 'Vêtements': 9500, 'Maison': 12000}
    prix = np.array([base[c] for c in cat]) * rng.lognormal(0, .25, n)
    prix = np.round(prix / 25) * 25
    out = rng.random(n) < .004
    prix[out] *= 10
    qte = rng.poisson(2.2, n) + 1
    remise = rng.choice([0, 0, 0, 5, 10, 15], n)
    montant = np.round(qte * prix * (1 - remise / 100))
    df = pd.DataFrame({'id_vente': np.arange(1, n + 1), 'date': dates.strftime('%Y-%m-%d'),
        'magasin': rng.choice(REG[:8], n), 'categorie': cat,
        'canal': rng.choice(['Boutique', 'En ligne', 'Marché'], n, p=[.55, .25, .20]),
        'segment_client': rng.choice(['Particulier', 'Entreprise', 'Revendeur'], n, p=[.7, .12, .18]),
        'quantite': qte, 'prix_unitaire': prix, 'remise_pct': remise, 'montant': montant,
        'mode_paiement': rng.choice(['Espèces', 'Mobile Money', 'Carte'], n, p=[.5, .4, .1]),
        'note_client': np.clip(np.round(rng.normal(3.9, 1, n)), 1, 5)})
    df['note_client'] = nan_inject(df['note_client'], .06)
    return add_dups(df, .03)


def telecom(n=7000):
    anc = rng.integers(1, 96, n); forfait = rng.choice(['Basic', 'Standard', 'Premium'], n, p=[.5, .35, .15])
    f = pd.Series(forfait).map({'Basic': 4000, 'Standard': 9000, 'Premium': 18000}).values
    data = np.round(np.clip(rng.gamma(2, 2, n) * (1 + (forfait == 'Premium')), .1, 60), 1)
    minutes = np.round(rng.gamma(3, 60, n))
    plaintes = rng.poisson(.8, n); retard = np.clip(np.round(rng.exponential(4, n)) - 2, 0, 60)
    age = np.clip(np.round(rng.normal(34, 11, n)), 18, 75); mm = rng.random(n) < .62
    z = -1.1 - .028 * anc + .45 * plaintes + .05 * retard - .0000 * f + .00003 * (f - 9000) - .25 * mm - .015 * (age - 34)
    churn = (rng.random(n) < 1 / (1 + np.exp(-z))).astype(int)
    df = pd.DataFrame({'id_client': np.arange(1, n + 1), 'anciennete_mois': anc, 'forfait': forfait, 'data_go': data,
        'minutes': minutes, 'nb_plaintes': plaintes, 'facture_mensuelle': f + np.round(rng.normal(0, 800, n)),
        'retard_paiement_jours': retard, 'age': age, 'region': rng.choice(REG, n),
        'mobile_money': np.where(mm, 'Oui', 'Non'), 'resiliation': churn})
    df['age'] = nan_inject(df['age'], .04)
    return df


def ingenierie(n=9000):
    ids = np.arange(1, n + 1)
    ts = pd.to_datetime('2024-01-01') + pd.to_timedelta(rng.integers(0, 86400 * 365, n), unit='s')
    fm = rng.choice(['%Y-%m-%d %H:%M:%S', '%d/%m/%Y %H:%M', '%Y/%m/%d'], n, p=[.7, .2, .1])
    horo = [t.strftime(f) for t, f in zip(ts, fm)]
    bad = rng.random(n) < .015
    horo = np.where(bad, '00/00/0000', horo)
    op = rng.choice(['Orange', 'MTN', 'Moov'], n, p=[.45, .35, .2])
    var = rng.random(n)
    op = np.where(var < .08, np.char.lower(op.astype(str)), np.where(var < .14, np.char.upper(op.astype(str)), np.where(var < .17, np.char.add(op.astype(str), ' '), op)))
    mt = np.round(rng.lognormal(9.2, 1.0, n) / 50) * 50
    mtxt = np.array([f'{int(m):,}'.replace(',', ' ') for m in mt], dtype=object)
    sty = rng.random(n)
    mtxt = np.where(sty < .2, np.char.add(mtxt.astype(str), ' FCFA'), mtxt)
    stat = rng.choice(['SUCCES', 'ECHEC', 'EN_ATTENTE'], n, p=[.88, .08, .04])
    region = rng.choice(REG, n)
    region = np.where(rng.random(n) < .05, np.where(region == 'Abidjan', 'Abidjan ', 'San Pedro'), region)
    df = pd.DataFrame({'id_transaction': ids, 'horodatage': horo, 'operateur': op, 'montant_fcfa': mtxt,
        'statut': stat, 'id_agent': rng.integers(1000, 1400, n), 'region': region,
        'frais_fcfa': nan_inject(pd.Series(np.round(mt * .01)), .05)})
    d = df.sample(frac=.04, random_state=3)
    return pd.concat([df, d], ignore_index=True).sample(frac=1, random_state=4).reset_index(drop=True)


def credit(n=6000):
    rev = np.round(rng.lognormal(12.6, .5, n) / 1000) * 1000
    montant = np.round(rev * rng.uniform(2, 14, n) / 5000) * 5000
    duree = rng.choice([6, 12, 18, 24, 36, 48], n, p=[.1, .3, .15, .25, .12, .08])
    taux = np.round(rng.normal(14, 3, n).clip(6, 28), 2)
    age = np.clip(np.round(rng.normal(38, 10, n)), 20, 70)
    anc = np.clip(np.round(rng.gamma(2, 3, n)), 0, 35)
    mens = montant / duree * (1 + taux / 100 * duree / 24)
    dti = np.round(mens / rev, 3)
    gar = rng.random(n) < .45
    secteur = rng.choice(['Commerce', 'Agriculture', 'Services', 'Industrie', 'Fonction publique', 'Transport'], n, p=[.28, .2, .2, .08, .16, .08])
    z = -3.4 + 3.2 * dti + .06 * (taux - 14) - .06 * anc - .7 * gar + .35 * (secteur == 'Agriculture') - .5 * (secteur == 'Fonction publique') - .01 * (age - 38)
    p = 1 / (1 + np.exp(-z)); defaut = (rng.random(n) < p).astype(int)
    retard = np.where(defaut == 1, rng.integers(90, 400, n), np.clip(np.round(rng.exponential(6, n)), 0, 85))
    date = pd.to_datetime('2021-01-01') + pd.to_timedelta(rng.integers(0, 1400, n), unit='D')
    df = pd.DataFrame({'id_credit': np.arange(1, n + 1), 'date_octroi': date.strftime('%Y-%m-%d'),
        'agence': rng.choice(REG[:8], n), 'produit': rng.choice(['Crédit commerce', 'Crédit agricole', 'Équipement', 'Consommation'], n, p=[.35, .25, .2, .2]),
        'montant_fcfa': montant, 'duree_mois': duree, 'taux_pct': taux, 'revenu_mensuel': rev, 'age': age, 'secteur': secteur,
        'anciennete_emploi_ans': anc, 'ratio_endettement': dti, 'garantie': np.where(gar, 'Oui', 'Non'),
        'retard_max_jours': retard, 'defaut': defaut})
    df['revenu_mensuel'] = nan_inject(df['revenu_mensuel'], .03)
    return df


def finance(jours=1000):
    actifs = {'Telecom CI': (.0004, .015), 'Banque UEMOA': (.0003, .013), 'Agro Palme': (.0005, .02), 'Energie CI': (.0002, .011), 'Cimenterie': (.0003, .017), 'Distribution': (.0004, .014)}
    dates = pd.bdate_range('2021-01-04', periods=jours)
    # facteur marché avec volatilité groupée
    vol = np.zeros(jours); r_m = np.zeros(jours); vol[0] = .008
    for t in range(1, jours):
        vol[t] = np.sqrt(.000002 + .08 * r_m[t - 1] ** 2 + .9 * vol[t - 1] ** 2)
        r_m[t] = .0002 + vol[t] * rng.standard_t(6) * .8
    idx = 1000 * np.exp(np.cumsum(r_m)); rows = []
    for a, (mu, sg) in actifs.items():
        beta = rng.uniform(.5, 1.4); eps = rng.standard_t(5, jours) * sg * .6
        r = mu + beta * r_m + eps
        px = 10000 * np.exp(np.cumsum(r)) / 10
        vol_ech = np.round(rng.lognormal(8, .5, jours) * (1 + 30 * np.abs(r)))
        for i in range(jours):
            rows.append((dates[i].strftime('%Y-%m-%d'), a, round(px[i], 1), int(vol_ech[i]), round(idx[i], 2)))
    df = pd.DataFrame(rows, columns=['date', 'actif', 'prix_cloture', 'volume', 'indice_marche'])
    df.loc[rng.random(len(df)) < .006, 'volume'] = np.nan
    return df.sort_values(['actif', 'date']).reset_index(drop=True)


def menages(n=6000):
    milieu = rng.choice(['Urbain', 'Rural'], n, p=[.55, .45]); educ = rng.choice(['Aucun', 'Primaire', 'Secondaire', 'Supérieur'], n, p=[.3, .3, .28, .12])
    taille = np.clip(rng.poisson(4.5, n), 1, 14); age = np.clip(np.round(rng.normal(44, 13, n)), 18, 90)
    eb = pd.Series(educ).map({'Aucun': 0, 'Primaire': .15, 'Secondaire': .4, 'Supérieur': .85}).values
    revenu = np.round(np.exp(11.3 + eb + .25 * (milieu == 'Urbain') + rng.normal(0, .55, n)) / 500) * 500
    dep = np.round(revenu * rng.uniform(.6, 1.05, n) / 100) * 100
    alim = np.round(dep * np.clip(rng.normal(.5 - .00000025 * revenu, .08, n), .2, .8) / 100) * 100
    df = pd.DataFrame({'id_menage': np.arange(1, n + 1), 'region': rng.choice(REG, n), 'milieu': milieu, 'taille_menage': taille,
        'age_chef': age, 'sexe_chef': rng.choice(['M', 'F'], n, p=[.72, .28]), 'niveau_educ': educ,
        'secteur_activite': rng.choice(['Agriculture', 'Commerce', 'Services', 'Industrie', 'Public'], n, p=[.38, .24, .2, .06, .12]),
        'revenu_mensuel': revenu, 'depenses_totales': dep, 'depenses_alimentaires': alim,
        'electricite': np.where(rng.random(n) < np.where(milieu == 'Urbain', .92, .55), 'Oui', 'Non'),
        'mobile_money': np.where(rng.random(n) < .6, 'Oui', 'Non'), 'poids_sondage': np.round(rng.uniform(.5, 2.5, n), 3)})
    df['age_chef'] = nan_inject(df['age_chef'], .03); df['revenu_mensuel'] = nan_inject(df['revenu_mensuel'], .02)
    return df


def sante(n=7000):
    dis = rng.choice(REG, n); typ = rng.choice(['CSU', 'Hôpital général', 'Clinique privée', 'Dispensaire'], n, p=[.4, .2, .15, .25])
    patho = rng.choice(['Paludisme', 'Infection respiratoire', 'Diarrhée', 'Hypertension', 'Diabète', 'Malnutrition'], n, p=[.32, .2, .14, .14, .1, .1])
    age = np.clip(np.round(rng.gamma(2.2, 14, n)), 0, 95); attente = np.round(np.clip(rng.gamma(2.5, 22, n), 3, 360))
    cout = np.round((3000 + 2500 * (typ == 'Hôpital général') + 6000 * (typ == 'Clinique privée') + 1200 * (patho == 'Diabète') + 700 * np.abs(rng.normal(0, 3, n)) + 25 * age) / 50) * 50
    z = -3 + .015 * age + .5 * (patho == 'Hypertension') + .9 * (patho == 'Malnutrition') + .004 * attente
    hosp = (rng.random(n) < 1 / (1 + np.exp(-z))).astype(int)
    df = pd.DataFrame({'id_consultation': np.arange(1, n + 1), 'date': (pd.to_datetime('2023-01-01') + pd.to_timedelta(rng.integers(0, 730, n), unit='D')).strftime('%Y-%m-%d'),
        'district': dis, 'type_etablissement': typ, 'pathologie': patho, 'age_patient': age, 'sexe': rng.choice(['F', 'M'], n, p=[.56, .44]),
        'delai_attente_min': attente, 'duree_consultation_min': np.clip(np.round(rng.normal(18, 7, n)), 5, 60), 'cout_soins_fcfa': cout,
        'hospitalise': hosp, 'satisfaction': np.clip(np.round(rng.normal(3.8 - .004 * attente + .5, .9, n)), 1, 5)})
    df['satisfaction'] = nan_inject(df['satisfaction'], .07)
    return df


def agriculture(n=6000):
    cult = rng.choice(['Cacao', 'Café', 'Anacarde', 'Hévéa', 'Riz', 'Manioc'], n, p=[.28, .12, .2, .1, .15, .15])
    sup = np.round(np.clip(rng.gamma(2, 2, n), .3, 40), 2); pluie = np.round(rng.normal(1300, 250, n)).clip(600, 2200)
    engr = np.round(np.clip(rng.gamma(2, 40, n) * (rng.random(n) < .6), 0, 600))
    coop = rng.random(n) < .4; mo = np.round(sup * rng.uniform(15, 40, n))
    base = pd.Series(cult).map({'Cacao': 550, 'Café': 380, 'Anacarde': 700, 'Hévéa': 1500, 'Riz': 2200, 'Manioc': 9000}).values
    rend = np.round(base * (1 + .00018 * (pluie - 1300) + .0009 * engr + .08 * coop) * rng.lognormal(0, .12, n))
    prix = np.round(pd.Series(cult).map({'Cacao': 1500, 'Café': 1100, 'Anacarde': 450, 'Hévéa': 650, 'Riz': 300, 'Manioc': 120}).values * rng.uniform(.85, 1.15, n) * (1 + .06 * coop))
    df = pd.DataFrame({'id_exploitation': np.arange(1, n + 1), 'campagne': rng.choice([2021, 2022, 2023, 2024], n), 'region': rng.choice(REG, n),
        'culture': cult, 'superficie_ha': sup, 'engrais_kg_ha': engr, 'pluviometrie_mm': pluie, 'main_oeuvre_jours': mo,
        'cooperative': np.where(coop, 'Oui', 'Non'), 'rendement_kg_ha': rend, 'prix_vente_fcfa_kg': prix,
        'revenu_fcfa': np.round(rend * sup * prix)})
    df['pluviometrie_mm'] = nan_inject(df['pluviometrie_mm'], .04)
    return df


def rh(n=5500):
    dep = rng.choice(['Production', 'Commercial', 'Finance', 'Informatique', 'Logistique', 'Ressources humaines'], n, p=[.3, .22, .12, .12, .16, .08])
    age = np.clip(np.round(rng.normal(36, 9, n)), 20, 62); anc = np.clip(np.round(rng.gamma(2, 2.5, n), 1), 0, 30)
    form = np.clip(np.round(rng.gamma(2, 10, n)), 0, 120); ev = np.clip(np.round(rng.normal(3.4, .8, n)), 1, 5)
    sal = np.round((180000 + 28000 * anc + 900 * form + 35000 * (ev - 3) + pd.Series(dep).map({'Informatique': 120000, 'Finance': 90000, 'Commercial': 40000}).fillna(0).values + rng.normal(0, 45000, n)).clip(75000) / 500) * 500
    z = -1.6 - .07 * anc - .35 * (ev - 3) + .00000 * sal + .6 * (dep == 'Commercial')
    q = (rng.random(n) < 1 / (1 + np.exp(-z))).astype(int)
    df = pd.DataFrame({'id_employe': np.arange(1, n + 1), 'date_embauche': (pd.to_datetime('2024-12-31') - pd.to_timedelta((anc * 365).astype(int), unit='D')).strftime('%Y-%m-%d'),
        'departement': dep, 'sexe': rng.choice(['F', 'M'], n, p=[.42, .58]), 'age': age, 'anciennete_ans': anc, 'salaire_mensuel_fcfa': sal,
        'heures_formation': form, 'evaluation': ev, 'absences_jours': rng.poisson(4, n), 'a_quitte': q})
    df['evaluation'] = nan_inject(df['evaluation'], .05)
    return df


def assurance(n=6500):
    zone = rng.choice(['Urbaine', 'Périurbaine', 'Rurale'], n, p=[.55, .3, .15]); usage = rng.choice(['Privé', 'Professionnel', 'Taxi'], n, p=[.7, .2, .1])
    age_v = np.clip(np.round(rng.gamma(3, 3, n)), 0, 30); age_c = np.clip(np.round(rng.normal(40, 11, n)), 18, 80)
    expo = np.round(rng.uniform(.2, 1, n), 2); bonus = np.round(rng.choice([.5, .6, .8, 1, 1.2, 1.5], n, p=[.1, .15, .25, .3, .12, .08]), 2)
    lam = expo * .09 * np.where(zone == 'Urbaine', 1.5, 1) * np.where(usage == 'Taxi', 2, 1) * (1 + .02 * age_v) * (1.3 - .004 * (age_c - 18)).clip(.7)
    nb = rng.poisson(lam)
    prime = np.round(60000 * expo * (1.1 + .5 * (zone == 'Urbaine') + .8 * (usage == 'Taxi')) * bonus / 500) * 500
    cout = np.array([np.round(np.sum(rng.lognormal(12.3, .9, k))) for k in nb])
    df = pd.DataFrame({'id_police': np.arange(1, n + 1), 'zone': zone, 'usage': usage, 'age_vehicule': age_v, 'age_conducteur': age_c,
        'exposition_annees': expo, 'coef_bonus_malus': bonus, 'prime_fcfa': prime, 'nb_sinistres': nb, 'cout_sinistres_fcfa': cout})
    df['age_conducteur'] = nan_inject(df['age_conducteur'], .03)
    return df


def logistique(n=6000):
    mode = rng.choice(['Camion', 'Rail', 'Maritime'], n, p=[.7, .12, .18]); dist = np.round(np.clip(rng.gamma(2.5, 180, n), 20, 2500))
    poids = np.round(np.clip(rng.gamma(2, 8, n), .5, 60), 1)
    k = pd.Series(mode).map({'Camion': 95, 'Rail': 60, 'Maritime': 40}).values
    cout = np.round((k * dist * poids * rng.lognormal(0, .12, n) / 1000 + 25000) / 100) * 100
    duree = np.round(dist / pd.Series(mode).map({'Camion': 45, 'Rail': 38, 'Maritime': 22}).values * rng.lognormal(0, .2, n) + rng.exponential(2, n), 1)
    pluie = rng.random(n) < .25
    retard = np.round(np.clip(rng.normal(1.5 + 3 * pluie + .002 * dist, 3, n), 0, 72), 1)
    inc = (rng.random(n) < 1 / (1 + np.exp(-(-3.7 + .0007 * dist + .9 * pluie + (mode == 'Camion') * .5)))).astype(int)
    df = pd.DataFrame({'id_livraison': np.arange(1, n + 1), 'date': (pd.to_datetime('2023-01-01') + pd.to_timedelta(rng.integers(0, 730, n), unit='D')).strftime('%Y-%m-%d'),
        'origine': rng.choice(['San-Pédro', 'Abidjan', 'Bouaké'], n, p=[.4, .45, .15]), 'destination': rng.choice(REG + ['Ouagadougou', 'Bamako'], n),
        'mode_transport': mode, 'distance_km': dist, 'poids_tonnes': poids, 'cout_fcfa': cout, 'duree_heures': duree,
        'retard_heures': retard, 'pluie': np.where(pluie, 'Oui', 'Non'), 'incident': inc})
    df['poids_tonnes'] = nan_inject(df['poids_tonnes'], .03)
    return df


# code, nom court, description, générateur, dictionnaire
M = {
 'data_analyst': ('Data analyst', 'Commerce et distribution : ventes de 8 points de vente sur 3 ans.', commerce,
   {'id_vente': 'Identifiant de la vente', 'date': 'Date (AAAA-MM-JJ)', 'magasin': 'Point de vente', 'categorie': 'Catégorie de produit', 'canal': 'Canal de vente', 'segment_client': 'Type de client', 'quantite': 'Quantité vendue', 'prix_unitaire': 'Prix unitaire en FCFA', 'remise_pct': 'Remise en %', 'montant': 'Montant encaissé en FCFA', 'mode_paiement': 'Mode de paiement', 'note_client': 'Note de satisfaction de 1 à 5'}),
 'data_scientist': ('Data scientist', 'Télécommunications : prédire la résiliation des abonnés.', telecom,
   {'id_client': 'Identifiant de l\'abonné', 'anciennete_mois': 'Ancienneté en mois', 'forfait': 'Forfait', 'data_go': 'Consommation data mensuelle en Go', 'minutes': 'Minutes d\'appel par mois', 'nb_plaintes': 'Nombre de plaintes au service client', 'facture_mensuelle': 'Facture mensuelle en FCFA', 'retard_paiement_jours': 'Retard moyen de paiement en jours', 'age': 'Âge', 'region': 'Région', 'mobile_money': 'Utilise le mobile money', 'resiliation': '1 si l\'abonné a résilié, 0 sinon'}),
 'data_engineer': ('Data engineer', 'Journaux bruts de transactions mobile money à nettoyer et normaliser (pipeline de qualité des données).', ingenierie,
   {'id_transaction': 'Identifiant de la transaction (des doublons existent)', 'horodatage': 'Date et heure, formats hétérogènes', 'operateur': 'Opérateur, casse et espaces incohérents', 'montant_fcfa': 'Montant en texte, parfois suffixé « FCFA » avec espaces', 'statut': 'SUCCES, ECHEC ou EN_ATTENTE', 'id_agent': 'Identifiant de l\'agent', 'region': 'Région, quelques variantes d\'écriture', 'frais_fcfa': 'Frais en FCFA'}),
 'analyste_risque_credit': ('Analyste risque crédit', 'Portefeuille de crédits d\'une institution financière : mesurer et modéliser le défaut.', credit,
   {'id_credit': 'Identifiant du crédit', 'date_octroi': 'Date d\'octroi', 'agence': 'Agence', 'produit': 'Produit de crédit', 'montant_fcfa': 'Montant octroyé en FCFA', 'duree_mois': 'Durée en mois', 'taux_pct': 'Taux d\'intérêt annuel en %', 'revenu_mensuel': 'Revenu mensuel de l\'emprunteur en FCFA', 'age': 'Âge', 'secteur': 'Secteur d\'activité', 'anciennete_emploi_ans': 'Ancienneté dans l\'emploi en années', 'ratio_endettement': 'Mensualité sur revenu', 'garantie': 'Garantie présentée', 'retard_max_jours': 'Retard maximal observé en jours', 'defaut': '1 si défaut (retard de 90 jours ou plus), 0 sinon'}),
 'modelisateur_financier': ('Modélisateur financier', 'Marchés financiers : cours de 6 actifs et indice de marché, 1000 séances chacun.', finance,
   {'date': 'Séance de bourse', 'actif': 'Nom de l\'actif', 'prix_cloture': 'Cours de clôture', 'volume': 'Volume échangé', 'indice_marche': 'Niveau de l\'indice de marché'}),
 'statisticien_economiste': ('Statisticien économiste', 'Enquête auprès de ménages : revenus, dépenses et conditions de vie.', menages,
   {'id_menage': 'Identifiant du ménage', 'region': 'Région', 'milieu': 'Urbain ou rural', 'taille_menage': 'Nombre de personnes', 'age_chef': 'Âge du chef de ménage', 'sexe_chef': 'Sexe du chef', 'niveau_educ': 'Niveau d\'éducation du chef', 'secteur_activite': 'Secteur d\'activité', 'revenu_mensuel': 'Revenu mensuel en FCFA', 'depenses_totales': 'Dépenses mensuelles totales en FCFA', 'depenses_alimentaires': 'Dépenses alimentaires en FCFA', 'electricite': 'Accès à l\'électricité', 'mobile_money': 'Utilise le mobile money', 'poids_sondage': 'Poids de sondage'}),
 'analyste_sante': ('Analyste en santé publique', 'Consultations dans des établissements de santé sur 2 ans.', sante,
   {'id_consultation': 'Identifiant', 'date': 'Date', 'district': 'District sanitaire', 'type_etablissement': 'Type d\'établissement', 'pathologie': 'Pathologie principale', 'age_patient': 'Âge du patient', 'sexe': 'Sexe', 'delai_attente_min': 'Délai d\'attente en minutes', 'duree_consultation_min': 'Durée de la consultation en minutes', 'cout_soins_fcfa': 'Coût des soins en FCFA', 'hospitalise': '1 si le patient a été hospitalisé', 'satisfaction': 'Satisfaction de 1 à 5'}),
 'analyste_agricole': ('Analyste agricole et agro-industrie', 'Exploitations cacao, café, anacarde, hévéa, riz et manioc sur 4 campagnes.', agriculture,
   {'id_exploitation': 'Identifiant', 'campagne': 'Année de campagne', 'region': 'Région', 'culture': 'Culture principale', 'superficie_ha': 'Superficie en hectares', 'engrais_kg_ha': 'Engrais en kg par hectare', 'pluviometrie_mm': 'Pluviométrie annuelle en mm', 'main_oeuvre_jours': 'Jours de main-d\'œuvre', 'cooperative': 'Membre d\'une coopérative', 'rendement_kg_ha': 'Rendement en kg par hectare', 'prix_vente_fcfa_kg': 'Prix de vente en FCFA par kg', 'revenu_fcfa': 'Revenu brut en FCFA'}),
 'analyste_rh': ('Analyste RH (people analytics)', 'Effectifs d\'une grande entreprise : salaires, évaluations et départs.', rh,
   {'id_employe': 'Identifiant', 'date_embauche': 'Date d\'embauche', 'departement': 'Département', 'sexe': 'Sexe', 'age': 'Âge', 'anciennete_ans': 'Ancienneté en années', 'salaire_mensuel_fcfa': 'Salaire mensuel en FCFA', 'heures_formation': 'Heures de formation suivies', 'evaluation': 'Évaluation annuelle de 1 à 5', 'absences_jours': 'Jours d\'absence', 'a_quitte': '1 si l\'employé a quitté l\'entreprise'}),
 'actuaire_assurance': ('Actuaire et analyste assurance', 'Portefeuille d\'assurance automobile : fréquence, sévérité et tarification.', assurance,
   {'id_police': 'Identifiant de la police', 'zone': 'Zone de résidence', 'usage': 'Usage du véhicule', 'age_vehicule': 'Âge du véhicule', 'age_conducteur': 'Âge du conducteur', 'exposition_annees': 'Exposition en années', 'coef_bonus_malus': 'Coefficient bonus-malus', 'prime_fcfa': 'Prime annuelle en FCFA', 'nb_sinistres': 'Nombre de sinistres', 'cout_sinistres_fcfa': 'Coût total des sinistres en FCFA'}),
 'analyste_logistique': ('Analyste logistique et supply chain', 'Livraisons de marchandises par camion, rail et mer.', logistique,
   {'id_livraison': 'Identifiant', 'date': 'Date', 'origine': 'Origine', 'destination': 'Destination', 'mode_transport': 'Mode de transport', 'distance_km': 'Distance en km', 'poids_tonnes': 'Poids en tonnes', 'cout_fcfa': 'Coût en FCFA', 'duree_heures': 'Durée en heures', 'retard_heures': 'Retard en heures', 'pluie': 'Pluie pendant le trajet', 'incident': '1 si un incident est survenu'}),
}

if __name__ == '__main__':
    cat = []
    for code, (nom, desc, fn, dico) in M.items():
        df = fn()
        assert len(df) >= 5000, code
        assert set(dico) == set(df.columns), (code, set(df.columns) ^ set(dico))
        df.to_csv(os.path.join(OUT, f'metier_{code}.csv'), index=False)
        cat.append({'code': code, 'nom': nom, 'description': desc, 'fichier': f'metier_{code}.csv', 'lignes': len(df),
                    'colonnes': [{'nom': c, 'description': dico[c]} for c in df.columns]})
        print(code, len(df))
    json.dump(cat, open(os.path.join(ROOT, 'data', 'metiers.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
