# Wahoo FIT Exporter 2.2

Correctif de l'export massif pour les comptes contenant plusieurs centaines d'activités.

## Changements par rapport à la V2

- une seule requête de résumé Wahoo à la fois ;
- pause volontaire de 1,5 seconde entre deux activités ;
- gestion explicite de `429 Too Many Requests` ;
- respect de l'en-tête `Retry-After` lorsqu'il est fourni ;
- reprise avec délais progressifs jusqu'à 120 secondes ;
- statut HTTP Wahoo conservé par les Functions au lieu de transformer un 429 en erreur 500 ;
- archive partielle créée en cas d'annulation ou d'erreur après plusieurs téléchargements ;
- fichier `rapport-export.txt` inclus dans le ZIP ;
- logs Netlify optionnels avec `DEBUG=true`.

## Déploiement

Remplacez les fichiers de la V2 dans votre dépôt GitHub par ceux de cette archive, puis poussez le commit. Netlify redéploiera automatiquement le site.

Les variables existantes restent inchangées :

- `WAHOO_CLIENT_ID`
- `WAHOO_CLIENT_SECRET`
- `WAHOO_REDIRECT_URI`
- `SESSION_SECRET`

Variable facultative :

- `DEBUG=true` pour afficher dans les logs Netlify chaque appel à la liste des activités, chaque résumé demandé et chaque limitation de débit.

## Durée prévisible

L'export est volontairement lent. Pour 485 activités, la temporisation minimale représente environ 12 minutes, auxquelles peuvent s'ajouter les pauses imposées par Wahoo. Laisser l'onglet ouvert jusqu'à la création du ZIP.

## Pourquoi l'export reste piloté par le navigateur

Une Function Netlify unique qui téléchargerait plusieurs centaines de FIT puis renverrait un gros ZIP risquerait de dépasser les limites de durée, de mémoire ou de taille de réponse d'une fonction synchrone. La V2.2 utilise donc des Functions courtes et séquentielles, tandis que le navigateur assemble l'archive.


## Correctif 2.2

Les fonctions `workouts` et `fit` réessaient désormais elles-mêmes les appels Wahoo limités, en respectant `Retry-After` et avec un délai progressif. Le navigateur conserve également son mécanisme de reprise.
