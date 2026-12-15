# Consigne : enrichir les banques d'examen DataEcon.CI (français, aucun emoji)

Fichiers : /home/claude/dataecon/app/data/exams/<outil>_<niveau>.json, format {"outil","niveau","questions":[{id,theme,question,code,options[4],correct,explication}]}.
Lis une banque existante et parcours le cours interactif /home/claude/dataecon/app/data/lessons/<outil>_<niveau>.json (titres des concepts = plan, vocabulaire à respecter).

Pour CHAQUE fichier demandé : écris un lot JSON dans /tmp/lots_<outil>/<niveau>.json puis fusionne :
`python3 /home/claude/dataecon/tools/merge_exam.py <outil>_<niveau> /tmp/lots_<outil>/<niveau>.json` (valide le format). Lot = {"questions":[...], "ouvertes":[...]}.

1) 20 NOUVELLES questions à choix multiple, ids q36 à q55 : 4 options distinctes, une seule bonne (correct = index 0 à 3, bien répartis), "theme", "code" facultatif (extrait court, sinon ""), "explication" d'une à deux phrases. Aucun doublon avec l'existant ; notions non encore testées.
2) 30 questions à RÉPONSE RÉDIGÉE, ids o1 à o30 : {"id","theme","question","modele","mots_cles"}. La question demande explication, justification, interprétation ou démarche en 2 à 5 phrases (pas de oui/non). "modele" = réponse modèle de 2 à 4 phrases. "mots_cles" = 3 à 6 groupes de notions attendues ; chaque groupe = alternatives séparées par | en minuscules sans accents, courtes, robustes (radicaux). Une bonne réponse déclenche au moins 70 % des groupes ; une réponse hors sujet aucun.
Exactitude : toute question de code ou de résultat doit être vérifiée en l'exécutant (python3+pandas, Rscript, sqlite3 ; données dans /home/claude/dataecon/app/static/data/*.csv). Débutant = bases ; intermédiaire = pratique courante ; avancé = niveau professionnel/expert.
Réponse finale : 2 lignes maximum (nombres de QCM / ouvertes par fichier). Ne modifie aucun autre fichier.
