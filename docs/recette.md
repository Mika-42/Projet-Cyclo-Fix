# Recette du 26 décembre 2026

[Exécution CF-32](https://github.com/Mika-42/Projet-Cyclo-Fix/actions/runs/51940601826) sur Ubuntu, Node 22, PostgreSQL 16 et Chrome sans interface. Six tests Node réussis, aucun ignoré. Installation propre avec npm ci, aucune vulnérabilité signalée par npm sur cette exécution.

| Parcours | Résultat attendu | Constat |
| --- | --- | --- |
| Accueil, inscription et compte | HTML, refus des champs invalides et doublons, ouverture de session, échappement | 200, 400, 409 et 303 observés, nom échappé |
| Accès et sécurité | Redirection interne, refus sans CSRF et clé avant lecture JSON | Redirections contrôlées, 403 et 401 observés |
| Changement | Refus sans effet si mot de passe faux, puis révocation des autres appareils | Second appareil admis avant succès et redirigé après, premier toujours connecté |
| Récupération | Même destination pour adresse connue ou inconnue, nouveau code distinct, expiration et cinq erreurs bloquantes | Redirections identiques, lecture 200 puis 404 après invalidation |
| Réinitialisation | Refuser le rejeu du code et du cookie copié | 400 au deuxième essai, cookie redirigé vers la connexion |
| Données de démonstration | Relance sans modification | Deux comptes identiques après deux exécutions |
| Interface | Sept pages sans débordement à 360 × 800, inscription et déconnexion utilisables | Sept contrôles réussis, navigation et message de déconnexion vérifiés |
| Swagger | Route du comptoir visible | Route présente dans Chrome, API testée séparément en HTTP |

La recette automatisée ne mesure pas le confort sur téléphone physique ni la facilité de navigation au clavier. Vérifier manuellement ces points et la saisie de la clé dans Swagger avant remise.

## Remise

Dépôt public commun [Mika-42/Projet-Cyclo-Fix](https://github.com/Mika-42/Projet-Cyclo-Fix). Au moment de la vérification, main contient seulement README.md et deux fichiers JavaScript. Intégrer la branche matis/trello-cyclofix après revue avant de considérer le lien comme prêt. Vérifier les droits du binôme (lecture constatée pour cristianoMartins17), puis la possibilité de dépôt tardif. Échéance initiale Moodle le 18 décembre 2026 à 23 h 59, heure de Paris. Chaque étudiant effectue sa propre remise.
