# Cyclo’Fix

Espace client d’un atelier de réparation de vélos. Express 5 rend les pages EJS côté serveur. Les parcours client fonctionnent sans JavaScript. Swagger UI est réservé à la documentation.

## Démarrage local

Cloner le dépôt puis ouvrir son répertoire.

```sh
git clone https://github.com/Mika-42/Projet-Cyclo-Fix.git
cd Projet-Cyclo-Fix
```

Utiliser Node.js 22 ou 24, npm et PostgreSQL 16. Créer deux bases distinctes, par exemple avec les commandes suivantes pour un rôle PostgreSQL local autorisé.

```sh
createdb cyclofix
createdb cyclofix_test
npm ci
cp .env.example .env
```

Renseigner dans .env les URL PostgreSQL DATABASE_URL et DATABASE_URL_TEST (par exemple postgres://localhost/cyclofix et postgres://localhost/cyclofix_test si le rôle local le permet). Réserver la seconde à des données jetables. Générer séparément COUNTER_KEY, CSRF_SECRET et RESET_CODE_KEY avec trois exécutions de la commande ci-dessous. La dernière clé doit décoder exactement 32 octets. Conserver les clés hors du dépôt.

```sh
node -p "require('node:crypto').randomBytes(32).toString('base64')"
```

```sh
npm run db:migrate
npm run seed
npm start
```

Ouvrir http://localhost:3000 (PORT configurable). Le point d’entrée est src/server.js. Les anciens fichiers app.js et routes.js à la racine restent des brouillons historiques hors du chemin d’exécution. Utiliser HTTPS en production avec NODE_ENV=production. Les cookies y sont Secure.

## Démonstration

Le chargement facultatif de données fonctionne en development ou test uniquement. Sur une base de démonstration vide il crée Alice Démo (alice@example.test, Alice2026demo) et Baptiste Démo (baptiste@example.test, Baptiste2026demo). Une nouvelle exécution conserve les comptes existants. Ne jamais utiliser ces accès publics sur une base réelle.

Pour tester un oubli, demander un code sur /forgot-password. Au comptoir, ouvrir /api-docs/, sélectionner Authorize, saisir la clé COUNTER_KEY puis utiliser Try it out sur POST /api/counter/reset-code avec l’adresse du compte. Reporter les six chiffres dans /reset-password. Ne pas partager la clé avec le client. Le client appelle le 03 84 00 00 00 ; l’atelier vérifie son identité avant de lui communiquer le code. Aucun compte comptoir, aucun envoi automatique de courriel. Une clé erronée ou absente donne 401, une adresse mal formée 400, un code absent ou expiré 404, une limite dépassée 429. Le JSON de la documentation est disponible sur /api-docs/openapi.json.

## Parcours et routes

| Route | Méthodes | Usage |
| --- | --- | --- |
| / | GET | Accueil et navigation selon la session |
| /register | GET, POST | Prénom, nom, adresse, mot de passe et confirmation ; connexion automatique |
| /login | GET, POST | Connexion et retour interne autorisé |
| /account | GET | Prénom, nom, adresse et date de création (session obligatoire) |
| /logout | POST | Révocation serveur de la session courante |
| /change-password | GET, POST | Mot de passe actuel et nouveau mot de passe confirmé (session obligatoire) |
| /forgot-password | GET, POST | Demande de code par adresse, réponse identique quel que soit le compte |
| /reset-password | GET, POST | Adresse, six chiffres, nouveau mot de passe et confirmation |
| /api/counter/reset-code | POST JSON | Lecture du code actif avec X-Counter-Key ; sans consommation |
| /api-docs/ | GET | Documentation Swagger |

La récupération réussie impose une nouvelle connexion. L’espace client ne couvre ni les réparations, ni les rendez-vous, ni les paiements, ni l’administration.

## Arborescence

- src/config.js valide les paramètres, src/server.js démarre et arrête le serveur.
- src/app.js configure Express, les middlewares et les routes.
- src/db/ contient le pool PostgreSQL, les migrations et les opérations paramétrées.
- src/services/ contient la validation, les sessions, Argon2id, CSRF, la récupération et les limites.
- src/routes/ regroupe les traitements HTTP et src/openapi.js décrit le contrat Swagger.
- views/ et public/ contiennent les pages EJS et la feuille de style native.
- tests/ et scripts/ contiennent les tests, les comptes de démonstration et la recette Chrome.

## Choix et limites

- Argon2id protège les mots de passe. Minimum 10 caractères dont un chiffre, maximum 256 unités UTF-16. Les noms sont limités à 100 unités et les adresses à 254. Les espaces extérieurs et la casse des adresses sont normalisés.
- PostgreSQL conserve uniquement les empreintes SHA-256 des jetons aléatoires de 32 octets. Les sessions expirent après deux heures sans prolongation. Le changement volontaire conserve la session courante. Une réinitialisation révoque toutes les sessions.
- AES-256-GCM permet au comptoir de lire le code pendant 15 minutes. Un nouveau code remplace le précédent. Cinq erreurs le rendent inutilisable. Les transactions verrouillent le compte avant le code.
- Les limites par IP sur 15 minutes sont de 20 connexions, 5 demandes, 30 réinitialisations et 60 lectures du comptoir. Elles sont configurables par RATE_LOGIN, RATE_FORGOT, RATE_RESET, RATE_COUNTER et RATE_WINDOW_MS (millisecondes). Compteurs locaux au processus, adaptés à une seule instance sans proxy. Les POST HTML nécessitent le champ _csrf signé, lié aux cookies de navigation et de session. Les erreurs 404/500 sont rendues en EJS, les erreurs du comptoir en JSON sans secret. Les logs se limitent aux diagnostics génériques.

## Vérification

```sh
npm test
node --env-file=.env --test
```

La première commande ignore les scénarios PostgreSQL si DATABASE_URL_TEST est absente. La seconde charge la configuration locale et applique les migrations sur la base de test. La configuration refuse les noms de base identiques, même avec deux rôles distincts. Utiliser une base de test dédiée et jetable, jamais des données d’application. La CI utilise une base éphémère, puis Chrome à 360 px via scripts/mobile.js. Pour reproduire cette étape, installer Chrome et exécuter les commandes suivantes.

```sh
npm install --no-save --ignore-scripts playwright-core@1.58.2
node --env-file=.env scripts/mobile.js
```

## Arrêt et redémarrage

Ctrl+C (SIGINT) ou SIGTERM arrête le serveur et ferme le pool PostgreSQL. Relancer avec `npm start` en conservant la même base et les mêmes clés. Les sessions valides persistent sans prolongation. Une configuration invalide ou une base inaccessible empêche le démarrage sans afficher les secrets.
