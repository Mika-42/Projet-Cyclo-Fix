# Cyclo’Fix

Espace client d’un atelier de réparation de vélos. Express 5 rend les pages EJS côté serveur. Les parcours client fonctionnent sans JavaScript. Swagger UI est réservé à la documentation.

## Démarrage local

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

Pour tester un oubli, demander un code sur /forgot-password. Au comptoir, ouvrir /api-docs/, sélectionner Authorize, saisir la clé COUNTER_KEY puis utiliser Try it out sur POST /api/counter/reset-code avec l’adresse du compte. Reporter les six chiffres dans /reset-password. Ne pas partager la clé avec le client.

## Choix et limites

- Argon2id protège les mots de passe. Minimum 10 caractères dont un chiffre, maximum 256 unités UTF-16. Les noms sont limités à 100 unités et les adresses à 254. Les espaces extérieurs et la casse des adresses sont normalisés.
- PostgreSQL conserve uniquement les empreintes SHA-256 des jetons aléatoires de 32 octets. Les sessions expirent après deux heures sans prolongation. Le changement volontaire conserve la session courante. Une réinitialisation révoque toutes les sessions.
- AES-256-GCM permet au comptoir de lire le code pendant 15 minutes. Un nouveau code remplace le précédent. Cinq erreurs le rendent inutilisable. Les transactions verrouillent le compte avant le code.
- Les limites par IP sur 15 minutes sont de 20 connexions, 5 demandes, 30 réinitialisations et 60 lectures du comptoir. Compteurs locaux au processus, adaptés à une seule instance sans proxy. Les POST HTML nécessitent le champ _csrf lié aux cookies de navigation et de session.

## Vérification

```sh
npm test
node --env-file=.env --test
```

La première commande ignore les scénarios PostgreSQL si DATABASE_URL_TEST est absente. La seconde charge la configuration locale et applique les migrations sur la base de test. Ne jamais utiliser deux URL désignant la même base. La CI utilise une base éphémère, puis Chrome à 360 px via scripts/mobile.js. Pour reproduire cette étape, installer Chrome et exécuter les commandes suivantes.

```sh
npm install --no-save --ignore-scripts playwright-core@1.58.2
node --env-file=.env scripts/mobile.js
```
