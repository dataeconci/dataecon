# Sécurité de DataEcon.Ci

## Protections en place
- Requêtes SQL : ORM SQLAlchemy partout, aucune requête construite à partir de saisies.
- CSRF : toute requête POST, PUT, PATCH ou DELETE doit provenir du même site (contrôle des en-têtes Origin, Referer et Sec-Fetch-Site) ; cookie SameSite=Lax.
- Connexion : 5 échecs en 15 minutes pour un même couple adresse IP / identifiant, 25 pour un identifiant, 40 pour une adresse IP : blocage de 15 minutes.
- Réinitialisation du mot de passe : code à 5 chiffres généré avec un générateur cryptographique, 5 essais maximum, code annulé ensuite ; le nouveau mot de passe ne peut être défini qu'après validation du code dans la même session ; réponse identique que le compte existe ou non.
- Mots de passe : 8 caractères minimum, lettres et chiffres, liste de mots de passe courants refusés.
- Cookies : HttpOnly, SameSite=Lax, Secure automatiquement en HTTPS.
- En-têtes : nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, HSTS en HTTPS, CSP (frame-ancestors, base-uri, form-action, object-src), pas de mise en cache des pages privées.
- Nginx : limitation de débit, fichiers cachés et sensibles refusés, versions masquées.
- Données privées : isolement par utilisateur et par entreprise.

## Variables d'environnement
- SECRET_KEY : à remplacer par une valeur aléatoire longue (voir ci-dessous). Sans clé, le site en génère une et la stocke dans app/data/.secret_key.
- ALLOWED_HOSTS (facultatif) : noms de domaine supplémentaires autorisés pour les formulaires, séparés par des virgules.

## Changer la clé secrète (à faire quand le site est validé)
Générer une clé :
    python -c "import secrets; print(secrets.token_hex(32))"
Puis ajouter dans le fichier .env, à côté de compose.yaml :
    SECRET_KEY=la_valeur_générée
Relancer : docker compose up -d. Les utilisateurs devront se reconnecter.
Faire de même pour le mot de passe PostgreSQL et les clés d'API : ne jamais les publier sur GitHub.
