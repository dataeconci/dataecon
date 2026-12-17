# Brief : rédiger un cours Excel interactif DataEcon.Ci (un niveau)

Langue : français professionnel, sans emoji. Format du fichier : même structure que `app/data/lessons/sql_intermediaire.json`
({outil:"excel", niveau, titre, description, concepts:[...]}). Chaque concept : id (`xl_deb_1`...), titre, objectif, explication
(markdown léger, 250-500 caractères minimum, pédagogique, exemples ivoiriens : cacao, anacarde, marchés, coopératives),
code_exemple (la formule ou la macro montrée, texte), question_reflexion, exercice.

## Exercice (obligatoire, vérifié automatiquement dans un vrai tableur navigateur)
exercice = {enonce, indice, solution_attendue (texte), mots_cles:[...], classeur, verif, solution}
- classeur: {feuilles:[{nom, cellules:{"A1":"Produit","B2":10,...}, fmt:{"B2":"pct"}, style:{...}, largeurs:{"A":18}}], donnees:{fichier:"ventes", feuille:"Ventes", lignes:500}, vba:"code initial", vba_ouvert:true}
  Fichiers CSV disponibles (app/static/data/): ventes (12000 l.: id_vente,date,produit,categorie,id_client,ville,canal,quantite,prix_unitaire,remise_pct,montant),
  clients, produits (produit,categorie,cout_unitaire,fournisseur_pays), menages, exportations, prix_marches.
  Utiliser `donnees` avec peu de lignes (200-1000) pour tri/filtre/TCD/graphique ; cellules en ligne pour les notions de base.
- verif: liste de contrôles (voir `app/static/js/xl_check.js`, fonction verify) :
  {feuille, cellule, valeur, tol, formule:"regex sur formule normalisée EN (ex: \"SUMIFS\")", format, style, non_vide, texte_contient} ; {feuille, plage, valeurs:[...]} ;
  {type:"graphique", genre, feuille} ; {type:"tcd", lignes, colonnes, valeur} ; {type:"filtre", masquees} ; {type:"cf", regle} ; {type:"validation"} ;
  {type:"nom", nom} ; {type:"feuille", nom} ; {type:"tri", plage, ordre} ; {type:"vba", sortie_contient, code_contient:[regex]}
- solution: {cellules:{feuille:{"B5":"=SOMME(B2:B4)"}}, actions:[...voir applyAction dans xl_check.js...], vba:"code", executer, entrees}
- Règle stricte : l'état initial ne doit PAS réussir la vérification, la solution DOIT la réussir.
- Exiger `formule` (regex) quand l'apprenant doit utiliser une fonction précise, pas une valeur tapée à la main.
- Ne pas exiger ce que l'interface ne sait pas faire : pas de volets figés, Solver, Power Query, macros enregistrées, UserForm, tableaux structurés (Ctrl+T) —
  ces notions s'expliquent seulement (sans exercice vérifié, mais l'exercice doit quand même exister : poser alors un exercice voisin vérifiable).
- Fonctions du moteur : voir `app/static/js/xl_engine.js` (FR et EN). VBA : voir `app/static/js/xl_vba.js` (pas de UserForm, pas de API Windows).

## Validation
`node tools/validate_excel.js app/data/lessons/excel_<niveau>.json` doit afficher tous les concepts valides. Corriger jusqu'à 0 erreur.
Ne jamais modifier le moteur sans me le signaler ; si une fonction manque, adapter l'exercice et le noter dans le rapport final.

## Volume attendu
24 à 30 concepts par niveau, progression régulière, un exercice distinct par concept (pas de doublon), énoncés précis avec cellules cibles.
Rapport final bref : nombre de concepts, validation, limites rencontrées.
