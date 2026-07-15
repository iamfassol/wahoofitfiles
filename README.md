# Wahoo FIT Exporter 2.6 — téléchargement manuel

Cette version corrige l'écran vide de la V2.5.

## Correction principale

La V2.5 masquait à la fois les zones « connecté » et « déconnecté », sans vérifier ensuite le cookie de session. La V2.6 ajoute `/api/session`, qui vérifie localement le cookie chiffré sans appeler Wahoo et sans consommer le quota API.

## Déploiement

1. Remplacez les fichiers du dépôt par ceux de cette archive.
2. Poussez le commit sur GitHub.
3. Attendez le redéploiement Netlify.
4. Conservez les mêmes variables d'environnement et la même URL OAuth.

Après ouverture, la page affiche soit le bouton de connexion, soit l'interface avec « Charger les activités ». Le chargement des activités reste manuel.
