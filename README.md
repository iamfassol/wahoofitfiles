# Wahoo FIT Exporter 2.3

Correctif du plantage de la fonction `workouts` observé dans Netlify.

## Cause corrigée

La V2.2 attendait dans la Function Netlify pendant les reprises après une limite Wahoo. Une attente cumulée de plusieurs dizaines de secondes pouvait dépasser la durée de la Function et produire une réponse vide ou illisible dans Chrome.

La V2.3 applique la séparation suivante :

- les Functions `workouts` et `fit` effectuent un seul appel Wahoo et répondent immédiatement ;
- si Wahoo limite l'appel, la Function renvoie un vrai statut HTTP 429 et `retry_after` ;
- le navigateur attend puis réessaie, sans immobiliser une Function Netlify ;
- les erreurs Wahoo portant le corps `{"error":"Too Many Requests"}` sont reconnues même si leur statut amont est 500 ;
- une requête navigateur bloquée est interrompue après 25 secondes puis relancée.

## Déploiement

Remplacez les fichiers du dépôt par ceux de cette archive et poussez le commit. Les variables Netlify restent inchangées :

- `WAHOO_CLIENT_ID`
- `WAHOO_CLIENT_SECRET`
- `WAHOO_REDIRECT_URI`
- `SESSION_SECRET`

Après le déploiement, fermez les anciens onglets de l'application et ouvrez-en un seul afin d'éviter des appels concurrents.
