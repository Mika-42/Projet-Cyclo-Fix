# Cyclo’Fix

Espace client d’un atelier de réparation de vélos. Express 5 rend les pages EJS côté serveur. Les parcours client fonctionnent sans JavaScript. Swagger UI est réservé à la documentation. Les données sont dans PostgreSQL (module `pg`), la mise en forme en HTML/CSS natifs.

Périmètre : comptes, connexion, espace client, déconnexion, mot de passe oublié ou changé. Volontairement exclus : paiement, rendez-vous, suivi des réparations, connexion sociale, compte administrateur et envoi de courriels.

## Démarrage local

Il faut Git, Node.js 22.9 ou plus récent (avec npm) et PostgreSQL 16, démarré. Versions vérifiées : Node.js 22 et PostgreSQL 16.

1. Récupérer le projet.

```sh
git clone https://github.com/Mika-42/Projet-Cyclo-Fix.git
cd Projet-Cyclo-Fix
npm ci
```

2. Créer les deux bases (remplacer `postgres` par votre rôle PostgreSQL si besoin). Le nom de la base de test doit finir par `_test`.

```sh
createdb -h localhost -U postgres cyclofix
createdb -h localhost -U postgres cyclofix_test
```

3. Copier la configuration (`cp .env.example .env`, ou `copy .env.example .env` sous Windows), puis remplacer UTILISATEUR et MOTDEPASSE dans les deux URL (voir [Configuration](#configuration)).

4. Lancer trois fois la commande suivante et coller un résultat différent dans COUNTER_KEY, CSRF_SECRET et RESET_CODE_KEY. Ne jamais versionner .env.

```sh
node -p "require('node:crypto').randomBytes(32).toString('base64')"
```

5. Créer les tables, les comptes d’exemple, puis lancer.

```sh
npm run db:migrate
npm run seed
npm start
```

Ouvrir http://localhost:3000 (PORT configurable). Arrêt avec Ctrl+C ; les comptes et les connexions restent en base au redémarrage. Utiliser HTTPS en production avec NODE_ENV=production.

Scripts disponibles : `npm start`, `npm test`, `npm run db:migrate`, `npm run seed`.

## Configuration

| Variable | Rôle |
| --- | --- |
| `NODE_ENV` | `development`, `test` ou `production` (cookies `Secure` en production) |
| `PORT` | Port HTTP, 3000 par défaut |
| `DATABASE_URL` | Base de l’application |
| `DATABASE_URL_TEST` | Base jetable des tests, nom terminé par `_test` |
| `COUNTER_KEY` | Clé du comptoir, 32 caractères minimum |
| `CSRF_SECRET` | Signature des jetons CSRF, 32 caractères minimum |
| `RESET_CODE_KEY` | Chiffrement des codes : 32 octets aléatoires en Base64 |
| `RATE_LIMIT_WINDOW_MS` | Fenêtre des limites, 900000 (15 min) par défaut |
| `RATE_LIMIT_LOGIN`, `_FORGOT`, `_RESET`, `_COUNTER` | Requêtes par IP et par fenêtre : 20, 5, 30, 60 |

## Routes et parcours

| Route | Accès | Effet |
| --- | --- | --- |
| `GET /` | public | Accueil |
| `GET`, `POST /register` | public | Inscription avec confirmation du mot de passe, ouvre une session |
| `GET`, `POST /login` | public | Connexion, puis `/account` ou `/change-password` |
| `POST /logout` | menu | Ferme la session de cet appareil seulement |
| `GET /account` | connecté | Prénom, nom, adresse et date de création |
| `GET`, `POST /change-password` | connecté | Garde la session courante, révoque les autres |
| `GET`, `POST /forgot-password` | public | Demande un code (réponse identique que le compte existe ou non) |
| `GET`, `POST /reset-password` | public | Code à six chiffres, à usage unique, valable 15 minutes |
| `POST /api/counter/reset-code` | clé du comptoir | Lit le code actif sans le consommer |
| `GET /api-docs/` | public | Documentation Swagger |

Une session dure deux heures. Le menu propose « Mon compte » et « Se déconnecter » une fois connecté. L’atelier se joint au 03 84 00 00 00.

## Gestion des erreurs

Saisie invalide : 400. Identifiants incorrects : 401. Jeton CSRF absent ou faux : 403. Adresse déjà inscrite : 409. Limite atteinte : 429. Page inconnue : 404. Une erreur interne renvoie 500 sans détail technique ; les transactions sont annulées.

## Organisation

- `src/server.js` démarre, `src/app.js` assemble, `src/config.js` lit la configuration.
- `src/routes` : pages et API du comptoir. `src/services` : sessions, CSRF, mots de passe, codes, limites, validation.
- `src/db` : connexion, migrations SQL et requêtes des sessions. `views` : pages EJS. `tests` : tests.

## Démonstration

Le chargement facultatif de données fonctionne en development ou test uniquement. Sur une base de démonstration vide il crée Alice Démo (alice@example.test, Alice2026demo) et Baptiste Démo (baptiste@example.test, Baptiste2026demo). Une nouvelle exécution conserve les comptes existants. Ne jamais utiliser ces accès publics sur une base réelle.

Pour tester un oubli, demander un code sur /forgot-password. Le client appelle le 03 84 00 00 00. Au comptoir, ouvrir /api-docs/, sélectionner Authorize, saisir la clé COUNTER_KEY puis utiliser Try it out sur POST /api/counter/reset-code avec un objet JSON tel que `{"email":"alice@example.test"}`. La réponse 200 donne `code` et `expiresAt`. Vérifier l’identité du client selon la procédure de l’atelier, lui lire les six chiffres, qu’il reporte dans /reset-password. Ne pas partager la clé avec lui. Réponses : 401 clé absente ou fausse, 400 adresse invalide, 404 aucun code actif, 429 trop d’appels.

## Choix et limites

- Argon2id protège les mots de passe (64 Mio, 3 passes, 4 voies, sel aléatoire). Seul src/services/password.js appelle la bibliothèque. Une adresse inconnue est vérifiée contre une empreinte fictive de même coût. Si ces paramètres changent, les anciennes empreintes restent valides mais leur durée de vérification diffère de l’empreinte fictive tant qu’elles ne sont pas recalculées. Minimum 10 caractères dont un chiffre, maximum 256 unités UTF-16. Les noms sont limités à 100 unités et les adresses à 254. Les espaces extérieurs et la casse des adresses sont normalisés.
- PostgreSQL conserve uniquement les empreintes SHA-256 des jetons aléatoires de 32 octets. Les sessions expirent après deux heures sans prolongation. Le changement volontaire conserve la session courante. Une réinitialisation révoque toutes les sessions.
- AES-256-GCM permet au comptoir de lire le code pendant 15 minutes. Un nouveau code remplace le précédent. Cinq erreurs le rendent inutilisable. Les transactions verrouillent le compte avant le code.
- Les limites par IP sur 15 minutes sont de 20 connexions, 5 demandes, 30 réinitialisations et 60 lectures du comptoir, modifiables par les variables RATE_LIMIT_* (réponse 429). Compteurs locaux au processus, adaptés à une seule instance sans proxy. Les POST HTML nécessitent le champ _csrf lié aux cookies de navigation et de session.

## Vérification

```sh
npm test
```

La commande lit .env s’il existe. Sans DATABASE_URL_TEST, les scénarios PostgreSQL sont ignorés. Les tests créent leurs comptes puis les suppriment ; ils lancent aussi de vrais serveurs pour vérifier les redémarrages. N’y mettre qu’une base jetable. `node scripts/smoke.js` vérifie en plus le redémarrage avec les comptes de démonstration (base de test uniquement, port 3081 libre). La CI utilise une base éphémère, puis Chrome à 360 px via scripts/mobile.js. Pour reproduire cette étape, installer Chrome et exécuter les commandes suivantes.

```sh
npm install --no-save --ignore-scripts playwright-core@1.58.2
node --env-file=.env scripts/mobile.js
```
