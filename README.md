# Wahoo FIT Exporter 2.5 — téléchargement manuel

Cette version retire l'export massif. Chaque ligne d'activité contient un bouton **Télécharger le FIT**.

## Déploiement

1. Remplacez les fichiers de votre dépôt par ceux de cette archive.
2. Poussez le commit sur GitHub.
3. Attendez le redéploiement Netlify.
4. Conservez les mêmes variables d'environnement et la même URL OAuth.

## Fonctionnement

- La page charge une seule page d'activités à la fois.
- Chaque clic sur « Télécharger le FIT » interroge le résumé de cette activité, puis renvoie le fichier FIT.
- En cas de réponse Wahoo `429 Too Many Requests`, aucun nouvel essai automatique n'est lancé. Le délai à respecter est affiché à côté du bouton.
- Si le chargement de la liste est limité, un bouton « Réessayer » apparaît.

## Variables Netlify

- `WAHOO_CLIENT_ID`
- `WAHOO_CLIENT_SECRET`
- `WAHOO_REDIRECT_URI`
- `SESSION_SECRET`
- `DEBUG` (facultatif)


## Changements 2.5

- aucun appel Wahoo au chargement de la page ; cliquez sur « Charger les activités » ;
- 100 activités par page par défaut ;
- mise en cache de chaque page dans `sessionStorage` ;
- transmission et affichage des en-têtes `X-RateLimit-*` reçus de Wahoo ;
- téléchargement FIT via `GET /v1/workouts/:id`, qui inclut `workout_summary.file.url`.
