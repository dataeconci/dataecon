# -*- coding: utf-8 -*-
"""Génère les tâches pratiques (et leurs réponses, calculées sur les données) par métier et par niveau.
Sortie : app/data/exams/pratique/<code>.json  (réponses côté serveur uniquement)"""
import json, os, math
import numpy as np, pandas as pd

ROOT = os.path.join(os.path.dirname(__file__), '..', 'app')
DATA = os.path.join(ROOT, 'static', 'data')
OUT = os.path.join(ROOT, 'data', 'exams', 'pratique')
os.makedirs(OUT, exist_ok=True)

REGLE = ("Sauf indication contraire : supprimez d'abord les lignes entièrement identiques (doublons exacts), "
         "ignorez les valeurs manquantes dans chaque calcul, utilisez l'écart-type d'échantillon (n-1) et les quantiles par interpolation linéaire.")


def ols(y, X):
    X = np.column_stack([np.ones(len(y)), X]); b, *_ = np.linalg.lstsq(X, y, rcond=None)
    r_ = y - X @ b; n, k = X.shape; s2 = r_ @ r_ / (n - k); cov = s2 * np.linalg.inv(X.T @ X)
    r2 = 1 - (r_ @ r_) / ((y - y.mean()) @ (y - y.mean())); return b, np.sqrt(np.diag(cov)), r2


def logit(y, x, it=50):
    X = np.column_stack([np.ones(len(y)), x]); b = np.zeros(2)
    for _ in range(it):
        p = 1 / (1 + np.exp(-X @ b)); W = p * (1 - p); b = b + np.linalg.solve(X.T @ (X * W[:, None]), X.T @ (y - p))
    return b


def r(v, d=2): return float(round(float(v), d))


class Tasks:
    def __init__(self): self.l = []
    def add(self, niv, enonce, ans, tol=0.005, kind='num'):
        self.l.append({'niveau': niv, 'enonce': enonce, 'reponse': ans, 'tol': tol, 'type': kind})


def generic(df, s, T):
    raw = len(df); dd = df.drop_duplicates(); c, c2, n, n2, x = s['cat'], s['cat2'], s['num'], s['num2'], s['x']
    miss, b, d = s.get('miss'), s.get('bin'), s.get('date')
    T.add('debutant', "Combien de lignes contient le fichier tel que fourni (en-tête exclu) ?", raw, 0)
    T.add('debutant', "Combien de lignes sont des doublons exacts d'une ligne précédente ?", int(df.duplicated().sum()), 0)
    T.add('debutant', f"Combien de valeurs manquantes contient la colonne « {miss} » (après suppression des doublons exacts) ?", int(dd[miss].isna().sum()), 0)
    T.add('debutant', f"Quelle est la moyenne de « {n} » ? (2 décimales)", r(dd[n].mean()))
    T.add('debutant', f"Quelle est la médiane de « {n} » ? (2 décimales)", r(dd[n].median()))
    T.add('debutant', f"Quelle est la modalité la plus fréquente de « {c} » ?", str(dd[c].value_counts().idxmax()), kind='txt')
    T.add('debutant', f"Quel est l'écart-type de « {n} » ? (2 décimales)", r(dd[n].std()))
    top = dd[c].value_counts().index[1]
    T.add('debutant', f"Quelle est la moyenne de « {n} » pour les lignes où « {c} » vaut « {top} » ? (2 décimales)", r(dd[dd[c] == top][n].mean()))
    g = dd.groupby(c2)[n].mean()
    T.add('intermediaire', f"Quelle modalité de « {c2} » a la moyenne de « {n} » la plus élevée ?", str(g.idxmax()), kind='txt')
    T.add('intermediaire', f"Quelle est cette moyenne la plus élevée de « {n} » par « {c2} » ? (2 décimales)", r(g.max()))
    sub = dd[[n, n2]].dropna()
    T.add('intermediaire', f"Quelle est la corrélation de Pearson entre « {n} » et « {n2} » (lignes complètes) ? (3 décimales)", r(sub.corr().iloc[0, 1], 3), 0.01)
    sx = dd[[n, x]].dropna(); bb, se, r2 = ols(sx[n].values, sx[[x]].values)
    T.add('intermediaire', f"On estime par MCO « {n} » = a + b × « {x} ». Quelle est la valeur de la pente b ? (3 décimales)", r(bb[1], 3), 0.01)
    q1, q3 = dd[n].quantile(.25), dd[n].quantile(.75); iq = q3 - q1
    T.add('intermediaire', f"Combien de valeurs de « {n} » sont aberrantes selon la règle de l'écart interquartile (hors de [Q1 - 1,5 IQR ; Q3 + 1,5 IQR]) ?", int(((dd[n] < q1 - 1.5 * iq) | (dd[n] > q3 + 1.5 * iq)).sum()), 0)
    imp = dd[miss].fillna(dd[miss].median())
    T.add('intermediaire', f"Après imputation des valeurs manquantes de « {miss} » par la médiane de la colonne, quel est l'écart-type de « {miss} » ? (3 décimales)", r(imp.std(), 3), 0.01)
    cat0 = dd[c].value_counts().index[0]
    if b is not None:
        T.add('intermediaire', f"Quel est le taux (en %) de « {b} » égal à 1 parmi les lignes où « {c} » vaut « {cat0} » ? (2 décimales)", r(dd[dd[c] == cat0][b].mean() * 100))
    else:
        T.add('intermediaire', f"Quelle part (en %) du total de « {n} » représente la modalité « {cat0} » de « {c} » ? (2 décimales)", r(dd[dd[c] == cat0][n].sum() / dd[n].sum() * 100))
    if d:
        m = pd.to_datetime(dd[d]).dt.strftime('%Y-%m'); T.add('intermediaire', f"Quel mois (AAAA-MM) présente le total de « {n} » le plus élevé ?", str(dd.groupby(m)[n].sum().idxmax()), kind='txt')
    else:
        cv = dd.groupby(c)[n].agg(lambda v: v.std() / v.mean()); T.add('intermediaire', f"Quelle modalité de « {c} » a le coefficient de variation (écart-type / moyenne) de « {n} » le plus élevé ?", str(cv.idxmax()), kind='txt')
    cols = [n2] if n2 != x else []
    reg = dd[[n, x] + cols].dropna(); bb2, se2, r22 = ols(reg[n].values, reg[[x] + cols].values)
    T.add('avance', f"Quel est le R² de la régression MCO de « {n} » sur " + " et ".join(f"« {v} »" for v in [x] + cols) + " (avec constante) ? (3 décimales)", r(r22, 3), 0.01)
    T.add('avance', f"Dans la régression simple de « {n} » sur « {x} », quelle est la statistique t de la pente ? (2 décimales)", r(bb[1] / se[1], 2), 0.02)
    T.add('avance', f"Quel est le 95e percentile de « {n} » ? (2 décimales)", r(dd[n].quantile(.95)))
    t2 = dd[c2].value_counts().index[:2]; a1, a2 = dd[dd[c2] == t2[0]][n].dropna(), dd[dd[c2] == t2[1]][n].dropna()
    tw = (a1.mean() - a2.mean()) / math.sqrt(a1.var() / len(a1) + a2.var() / len(a2))
    T.add('avance', f"Test t de Welch (variances inégales) de l'égalité des moyennes de « {n} » entre « {t2[0]} » et « {t2[1]} » de « {c2} » : quelle est la statistique t (« {t2[0]} » moins « {t2[1]} ») ? (2 décimales)", r(tw, 2), 0.02)
    other = b if b else c2
    ct = pd.crosstab(dd[c], dd[other]); exp = np.outer(ct.sum(1), ct.sum(0)) / ct.values.sum(); chi = ((ct.values - exp) ** 2 / exp).sum()
    T.add('avance', f"Quelle est la statistique du khi-deux d'indépendance de Pearson (sans correction) entre « {c} » et « {other} » ? (1 décimale)", r(chi, 1), 0.01)
    sh = dd.groupby(c)[n].sum().sort_values(ascending=False); T.add('avance', f"Quelle part (en %) du total de « {n} » représentent les 3 modalités les plus importantes de « {c} » ? (2 décimales)", r(sh.head(3).sum() / sh.sum() * 100))
    if b is not None:
        lg = dd[[b, x]].dropna(); co = logit(lg[b].values.astype(float), lg[x].values.astype(float))
        T.add('avance', f"On estime une régression logistique de « {b} » sur « {x} » seule (avec constante). Quel est le coefficient de « {x} » ? (4 décimales)", r(co[1], 4), 0.03)
        T.add('avance', f"Dans ce même modèle logistique, quel est l'odds ratio associé à une hausse d'une unité de « {x} » ? (4 décimales)", r(math.exp(co[1]), 4), 0.02)
    else:
        z = (dd[n] - dd[n].mean()) / dd[n].std(); T.add('avance', f"Combien de lignes ont un score centré-réduit de « {n} » supérieur à 2 en valeur absolue ?", int((z.abs() > 2).sum()), 0)
        T.add('avance', f"Quel est le coefficient d'asymétrie (skewness, estimateur d'échantillon ajusté) de « {n} » ? (2 décimales)", r(dd[n].skew(), 2), 0.02)


SPEC = {
 'data_analyst': dict(cat='categorie', cat2='magasin', num='montant', num2='quantite', x='quantite', miss='note_client', date='date'),
 'data_scientist': dict(cat='forfait', cat2='region', num='facture_mensuelle', num2='data_go', x='anciennete_mois', miss='age', bin='resiliation'),
 'analyste_risque_credit': dict(cat='secteur', cat2='agence', num='montant_fcfa', num2='revenu_mensuel', x='ratio_endettement', miss='revenu_mensuel', bin='defaut', date='date_octroi'),
 'statisticien_economiste': dict(cat='region', cat2='milieu', num='revenu_mensuel', num2='depenses_totales', x='taille_menage', miss='age_chef'),
 'analyste_sante': dict(cat='pathologie', cat2='district', num='cout_soins_fcfa', num2='delai_attente_min', x='age_patient', miss='satisfaction', bin='hospitalise', date='date'),
 'analyste_agricole': dict(cat='culture', cat2='region', num='rendement_kg_ha', num2='superficie_ha', x='engrais_kg_ha', miss='pluviometrie_mm'),
 'analyste_rh': dict(cat='departement', cat2='sexe', num='salaire_mensuel_fcfa', num2='heures_formation', x='anciennete_ans', miss='evaluation', bin='a_quitte', date='date_embauche'),
 'actuaire_assurance': dict(cat='zone', cat2='usage', num='prime_fcfa', num2='age_vehicule', x='exposition_annees', miss='age_conducteur'),
 'analyste_logistique': dict(cat='mode_transport', cat2='destination', num='cout_fcfa', num2='distance_km', x='distance_km', miss='poids_tonnes', bin='incident', date='date'),
}


def extras(code, df, T):
    dd = df.drop_duplicates()
    if code == 'analyste_risque_credit':
        T.add('debutant', "Quel est le taux de défaut global du portefeuille (en %) ? (2 décimales)", r(dd.defaut.mean() * 100))
        g = dd.groupby('secteur').defaut.mean(); T.add('intermediaire', "Quel secteur présente le taux de défaut le plus élevé ?", str(g.idxmax()), kind='txt')
        T.add('intermediaire', "Quel est ce taux de défaut maximal par secteur (en %) ? (2 décimales)", r(g.max() * 100))
        T.add('avance', "La perte attendue se calcule par montant × défaut × LGD avec LGD = 45 %. Quelle est la perte attendue totale du portefeuille en millions de FCFA ? (2 décimales)", r((dd.montant_fcfa * dd.defaut * .45).sum() / 1e6))
    elif code == 'actuaire_assurance':
        T.add('debutant', "Quel est le nombre total de sinistres du portefeuille ?", int(dd.nb_sinistres.sum()), 0)
        T.add('intermediaire', "Quelle est la fréquence annuelle des sinistres (somme des sinistres / somme des expositions) ? (4 décimales)", r(dd.nb_sinistres.sum() / dd.exposition_annees.sum(), 4), 0.01)
        T.add('intermediaire', "Quelle est la sévérité moyenne (coût total / nombre total de sinistres) en FCFA ? (0 décimale)", r(dd.cout_sinistres_fcfa.sum() / dd.nb_sinistres.sum(), 0), 0.01)
        T.add('avance', "Quel est le ratio sinistres sur primes (loss ratio, en %) du portefeuille ? (2 décimales)", r(dd.cout_sinistres_fcfa.sum() / dd.prime_fcfa.sum() * 100), 0.01)
        f = {u: t.nb_sinistres.sum() / t.exposition_annees.sum() for u, t in dd.groupby('usage')}
        T.add('avance', "Quel usage de véhicule présente la fréquence de sinistres la plus élevée (sinistres / exposition) ?", max(f, key=f.get), kind='txt')
    elif code == 'analyste_agricole':
        g = dd.groupby('culture').revenu_fcfa.sum(); T.add('intermediaire', "Quelle culture génère le revenu total le plus élevé ?", str(g.idxmax()), kind='txt')
        T.add('avance', "Quelle est la différence de rendement moyen (kg/ha) pour la culture Cacao entre exploitations membres d'une coopérative et non membres (membres moins non-membres) ? (2 décimales)", r(dd[(dd.culture == 'Cacao') & (dd.cooperative == 'Oui')].rendement_kg_ha.mean() - dd[(dd.culture == 'Cacao') & (dd.cooperative == 'Non')].rendement_kg_ha.mean()))
    elif code == 'statisticien_economiste':
        d2 = dd.dropna(subset=['revenu_mensuel']); v = np.sort(d2.revenu_mensuel.values); n = len(v)
        gini = (2 * np.sum((np.arange(1, n + 1)) * v) / (n * v.sum())) - (n + 1) / n
        T.add('avance', "Quel est l'indice de Gini du revenu mensuel (formule sur données triées, sans pondération, lignes avec revenu renseigné) ? (3 décimales)", r(gini, 3), 0.01)
        pc = (d2.revenu_mensuel / d2.taille_menage); seuil = pc.median() * .5
        T.add('avance', "Seuil de pauvreté relative = 50 % de la médiane du revenu par personne (revenu / taille du ménage). Quelle part (en %) des ménages (lignes avec revenu renseigné) est sous ce seuil ? (2 décimales)", r((pc < seuil).mean() * 100))
    elif code == 'analyste_logistique':
        w = dd.dropna(subset=['poids_tonnes'])
        T.add('intermediaire', "Quel est le coût par tonne-kilomètre (somme des coûts / somme de poids × distance, lignes avec poids renseigné) en FCFA ? (2 décimales)", r(w.cout_fcfa.sum() / (w.poids_tonnes * w.distance_km).sum()))
        T.add('avance', "Quelle est la différence entre le retard moyen (heures) des trajets avec pluie et sans pluie (avec moins sans) ? (2 décimales)", r(dd[dd.pluie == 'Oui'].retard_heures.mean() - dd[dd.pluie == 'Non'].retard_heures.mean()))
    elif code == 'analyste_sante':
        T.add('intermediaire', "Quel est le délai d'attente médian (minutes) à l'hôpital général ? (1 décimale)", r(dd[dd.type_etablissement == 'Hôpital général'].delai_attente_min.median(), 1))
    elif code == 'analyste_rh':
        T.add('intermediaire', "Quel est le taux de départ (en %) du département Commercial ? (2 décimales)", r(dd[dd.departement == 'Commercial'].a_quitte.mean() * 100))
        T.add('avance', "Quel est l'écart de salaire moyen entre hommes et femmes (hommes moins femmes, FCFA, 0 décimale) ?", r(dd[dd.sexe == 'M'].salaire_mensuel_fcfa.mean() - dd[dd.sexe == 'F'].salaire_mensuel_fcfa.mean(), 0), 0.02)
    elif code == 'data_scientist':
        T.add('intermediaire', "Quel est le taux de résiliation (en %) des abonnés ayant au moins 2 plaintes ? (2 décimales)", r(dd[dd.nb_plaintes >= 2].resiliation.mean() * 100))
    elif code == 'data_analyst':
        T.add('intermediaire', "Quel canal génère le plus grand chiffre d'affaires total ?", str(dd.groupby('canal').montant.sum().idxmax()), kind='txt')
        T.add('avance', "Quel est le chiffre d'affaires total de l'année 2023 en millions de FCFA ? (2 décimales)", r(dd[pd.to_datetime(dd.date).dt.year == 2023].montant.sum() / 1e6))


def finance(df):
    T = Tasks(); df = df.copy(); df['date'] = pd.to_datetime(df.date)
    P = df.pivot(index='date', columns='actif', values='prix_cloture'); I = df.drop_duplicates('date').set_index('date').indice_marche.sort_index()
    R = np.log(P).diff().dropna(); Rm = np.log(I).diff().dropna()
    T.add('debutant', "Combien de lignes contient le fichier (en-tête exclu) ?", len(df), 0)
    T.add('debutant', "Combien d'actifs distincts contient le fichier ?", int(df.actif.nunique()), 0)
    T.add('debutant', "Combien de valeurs manquantes contient la colonne « volume » ?", int(df.volume.isna().sum()), 0)
    T.add('debutant', "Quel est le dernier cours de clôture de « Telecom CI » ? (1 décimale)", r(P['Telecom CI'].iloc[-1], 1), 0.001)
    T.add('debutant', "Quel est le cours de clôture maximal de « Agro Palme » sur la période ? (1 décimale)", r(P['Agro Palme'].max(), 1), 0.001)
    T.add('debutant', "Quel est le volume moyen échangé de « Cimenterie » (valeurs manquantes ignorées) ? (0 décimale)", r(df[df.actif == 'Cimenterie'].volume.mean(), 0), 0.005)
    T.add('debutant', "Quel actif a le volume total échangé le plus élevé ?", str(df.groupby('actif').volume.sum().idxmax()), kind='txt')
    T.add('debutant', "Quelle est la première date de cotation du fichier (AAAA-MM-JJ) ?", df.date.min().strftime('%Y-%m-%d'), kind='txt')
    T.add('intermediaire', "Les rendements sont les rendements logarithmiques quotidiens ln(Pt / Pt-1). Quel est le rendement moyen quotidien de « Telecom CI » en % ? (4 décimales)", r(R['Telecom CI'].mean() * 100, 4), 0.02)
    vol = R.std() * math.sqrt(252) * 100
    T.add('intermediaire', "Quelle est la volatilité annualisée (écart-type quotidien × racine de 252, en %) de « Agro Palme » ? (2 décimales)", r(vol['Agro Palme']), 0.01)
    T.add('intermediaire', "Quel actif a la volatilité annualisée la plus élevée ?", str(vol.idxmax()), kind='txt')
    T.add('intermediaire', "Quelle est la corrélation des rendements entre « Telecom CI » et « Banque UEMOA » ? (3 décimales)", r(R['Telecom CI'].corr(R['Banque UEMOA']), 3), 0.02)
    be = np.cov(R['Cimenterie'].loc[Rm.index], Rm)[0, 1] / Rm.var()
    T.add('intermediaire', "Quel est le bêta de « Cimenterie » par rapport à l'indice de marché (covariance des rendements log / variance des rendements log de l'indice) ? (3 décimales)", r(be, 3), 0.02)
    T.add('intermediaire', "Quel actif a le rendement total le plus élevé entre la première et la dernière séance ((P final / P initial) - 1) ?", str((P.iloc[-1] / P.iloc[0] - 1).idxmax()), kind='txt')
    T.add('intermediaire', "Quel est le rendement total en % de l'indice de marché sur la période ? (2 décimales)", r((I.iloc[-1] / I.iloc[0] - 1) * 100), 0.01)
    T.add('intermediaire', "Combien de jours de baisse (rendement log négatif) compte « Energie CI » ?", int((R['Energie CI'] < 0).sum()), 0)
    T.add('intermediaire', "Quelle est la plus forte hausse quotidienne (rendement log en %) de « Distribution » ? (2 décimales)", r(R['Distribution'].max() * 100), 0.01)
    T.add('avance', "Quelle est la VaR historique à 95 % sur 1 jour de « Energie CI » (percentile 5 des rendements log, en %, valeur négative) ? (3 décimales)", r(R['Energie CI'].quantile(.05) * 100, 3), 0.02)
    x = R['Energie CI']; es = x[x <= x.quantile(.05)].mean() * 100
    T.add('avance', "Quelle est l'Expected Shortfall historique à 95 % de « Energie CI » (moyenne des rendements log inférieurs ou égaux au percentile 5, en %) ? (3 décimales)", r(es, 3), 0.02)
    pd_ = P['Distribution']; mdd = ((pd_ / pd_.cummax()) - 1).min() * 100
    T.add('avance', "Quel est le drawdown maximal de « Distribution » (plus forte baisse depuis un maximum antérieur, en %, valeur négative) ? (2 décimales)", r(mdd), 0.01)
    sh = R['Banque UEMOA'].mean() / R['Banque UEMOA'].std() * math.sqrt(252)
    T.add('avance', "Quel est le ratio de Sharpe annualisé de « Banque UEMOA » (moyenne / écart-type des rendements log × racine de 252, taux sans risque nul) ? (3 décimales)", r(sh, 3), 0.02)
    T.add('avance', "Quel est le coefficient d'aplatissement excédentaire (kurtosis en excès) des rendements log de « Telecom CI » ? (2 décimales)", r(R['Telecom CI'].kurt(), 2), 0.03)
    T.add('avance', "Quelle est la volatilité annualisée (%) d'un portefeuille équipondéré des 6 actifs (rendement quotidien = moyenne des 6 rendements log) ? (2 décimales)", r(R.mean(axis=1).std() * math.sqrt(252) * 100), 0.01)
    T.add('avance', "Quelle est l'autocorrélation d'ordre 1 des rendements log au carré de l'indice de marché ? (3 décimales)", r(pd.Series(Rm ** 2).autocorr(1), 3), 0.05)
    return T


def ingenierie(df):
    T = Tasks(); dd = df.drop_duplicates()
    def parse(s):
        for f in ('%Y-%m-%d %H:%M:%S', '%d/%m/%Y %H:%M', '%Y/%m/%d'):
            try: return pd.to_datetime(s, format=f)
            except Exception: pass
        return pd.NaT
    ts = dd.horodatage.map(parse)
    mont = dd.montant_fcfa.astype(str).str.replace('FCFA', '', regex=False).str.replace(' ', '', regex=False).astype(float)
    op = dd.operateur.str.strip().str.lower()
    reg = dd.region.str.strip().replace({'San Pedro': 'San-Pédro'})
    T.add('debutant', "Combien de lignes contient le fichier tel que fourni (en-tête exclu) ?", len(df), 0)
    T.add('debutant', "Combien de lignes sont des doublons exacts d'une ligne précédente ?", int(df.duplicated().sum()), 0)
    T.add('debutant', "Combien de valeurs distinctes brutes la colonne « operateur » contient-elle (sans aucun nettoyage, après suppression des doublons exacts) ?", int(dd.operateur.nunique()), 0)
    T.add('debutant', "Combien d'opérateurs distincts reste-t-il après suppression des espaces autour du texte et passage en minuscules ?", int(op.nunique()), 0)
    T.add('debutant', "Combien de valeurs manquantes contient « frais_fcfa » (après suppression des doublons exacts) ?", int(dd.frais_fcfa.isna().sum()), 0)
    T.add('debutant', "Combien d'identifiants « id_transaction » distincts le fichier contient-il ?", int(df.id_transaction.nunique()), 0)
    T.add('debutant', "Combien de lignes (après suppression des doublons exacts) ont un statut ECHEC ?", int((dd.statut == 'ECHEC').sum()), 0)
    T.add('debutant', "Combien de lignes (après suppression des doublons exacts) ont un horodatage égal à « 00/00/0000 » ?", int((dd.horodatage == '00/00/0000').sum()), 0)
    T.add('intermediaire', "Après suppression des doublons exacts et conversion de « montant_fcfa » en nombre (retrait de « FCFA » et des espaces), quel est le montant total en millions de FCFA ? (2 décimales)", r(mont.sum() / 1e6), 0.002)
    T.add('intermediaire', "Quel est le montant moyen d'une transaction SUCCES (même nettoyage) en FCFA ? (0 décimale)", r(mont[dd.statut == 'SUCCES'].mean(), 0), 0.005)
    T.add('intermediaire', "Combien de régions distinctes obtient-on après suppression des espaces autour du texte et regroupement de « San Pedro » avec « San-Pédro » ?", int(reg.nunique()), 0)
    T.add('intermediaire', "Combien d'horodatages ne sont pas convertibles en date (formats valides : AAAA-MM-JJ hh:mm:ss, JJ/MM/AAAA hh:mm, AAAA/MM/JJ) ?", int(ts.isna().sum()), 0)
    T.add('intermediaire', "Quel est le taux d'échec (en % des lignes dédoublonnées) ? (2 décimales)", r((dd.statut == 'ECHEC').mean() * 100))
    g = dd.assign(op=op).groupby('op').size(); T.add('intermediaire', "Quel opérateur (en minuscules, après nettoyage) compte le plus de transactions ?", str(g.idxmax()), kind='txt')
    T.add('intermediaire', "Quel est le rapport moyen frais / montant en % (lignes avec frais renseigné, même nettoyage) ? (3 décimales)", r((dd.frais_fcfa / mont).dropna().mean() * 100, 3), 0.02)
    T.add('intermediaire', "Combien d'agents distincts (id_agent) apparaissent dans les données dédoublonnées ?", int(dd.id_agent.nunique()), 0)
    ok = ts.dropna(); mo = ok.dt.strftime('%Y-%m').value_counts()
    T.add('avance', "Parmi les horodatages valides, quel mois (AAAA-MM) compte le plus de transactions ?", str(mo.idxmax()), kind='txt')
    av = ts[dd.horodatage.str.contains(':', na=False)].dropna(); T.add('avance', "Parmi les horodatages valides contenant une heure, quelle heure de la journée (0 à 23) compte le plus de transactions ?", int(av.dt.hour.value_counts().idxmax()), 0)
    p99 = mont.quantile(.99); T.add('avance', "Quel est le 99e percentile des montants nettoyés (FCFA, 0 décimale) ?", r(p99, 0), 0.01)
    T.add('avance', "Combien de transactions dépassent strictement ce 99e percentile ?", int((mont > p99).sum()), 0)
    s = dd.assign(m=mont, op=op).query("statut == 'SUCCES'").groupby('op').m.sum(); T.add('avance', "Quel opérateur réalise le plus gros montant total de transactions SUCCES ?", str(s.idxmax()), kind='txt')
    T.add('avance', "Quel est le montant total (millions de FCFA) des transactions SUCCES de la région « San-Pédro » après correction des régions ? (2 décimales)", r(mont[(dd.statut == 'SUCCES') & (reg == 'San-Pédro')].sum() / 1e6), 0.005)
    T.add('avance', "Combien de lignes restent après suppression des doublons sur « id_transaction » seul (en gardant la première occurrence) ?", int(df.drop_duplicates('id_transaction').shape[0]), 0)
    T.add('avance', "Quelle est la médiane des montants nettoyés des transactions de plus de 10 000 FCFA ? (0 décimale)", r(mont[mont > 10000].median(), 0), 0.005)
    T.add('avance', "Quel est le nombre moyen de transactions par jour calendaire (parmi les horodatages valides) ? (2 décimales)", r(len(ok) / ok.dt.date.nunique()), 0.01)
    T.add('avance', "Quelle est la part (en %) des transactions SUCCES de l'opérateur « orange » après nettoyage, parmi toutes les lignes dédoublonnées ? (2 décimales)", r(((dd.statut == 'SUCCES') & (op == 'orange')).mean() * 100))
    return T


if __name__ == '__main__':
    for code in list(SPEC) + ['modelisateur_financier', 'data_engineer']:
        df = pd.read_csv(os.path.join(DATA, f'metier_{code}.csv'))
        if code == 'modelisateur_financier': T = finance(df)
        elif code == 'data_engineer': T = ingenierie(df)
        else:
            T = Tasks(); generic(df, SPEC[code], T); extras(code, df, T)
        pc = {}
        for t in T.l:
            pc[t['niveau']] = pc.get(t['niveau'], 0) + 1
            if isinstance(t['reponse'], float) and (math.isnan(t['reponse']) or math.isinf(t['reponse'])): raise SystemExit('NaN ' + code + t['enonce'])
        json.dump({'code': code, 'regle': REGLE if code not in ('modelisateur_financier', 'data_engineer') else '', 'taches': T.l}, open(os.path.join(OUT, code + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(code, pc)
