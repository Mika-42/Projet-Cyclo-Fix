# Recette du 31 décembre 2026

Exécution locale sur Linux, Node 22, PostgreSQL 16 : `npm test` et `node scripts/smoke.js` réussis, aucune vulnérabilité signalée par npm.

| Parcours | Vérifié par |
| --- | --- |
| Inscription, connexion, sessions, comptoir, récupération | tests/account.test.js |
| Inscription concurrente, CSRF, transaction, réinitialisations simultanées, limites | tests/parcours.test.js |
| Redémarrage du serveur et cookie copié après déconnexion | scripts/smoke.js |
| CF-18 : saisies refusées, doublon, 401 indiscernables, retour interne, redémarrage, déconnexion | tests/inscription-connexion.test.js |
| CF-25, CF-26 : changement, comptoir, codes, compteur persistant, connexion concurrente, 429 puis retour | tests/recuperation.test.js |

À vérifier à la main avant remise : affichage sur téléphone, navigation au clavier, saisie de la clé dans Swagger.
