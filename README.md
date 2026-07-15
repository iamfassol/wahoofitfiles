# Wahoo FIT Exporter — V2 export en masse

Cette version permet de :

- connecter un compte Wahoo via OAuth 2.0 ;
- afficher l'historique des activités ;
- récupérer automatiquement toutes les pages de l'historique ;
- télécharger le fichier FIT de chaque activité ;
- assembler les fichiers dans une archive ZIP directement dans le navigateur ;
- ignorer proprement les activités sans fichier FIT ;
- annuler un export en cours.

## Mise à jour depuis la V1

Remplacez le contenu de votre dépôt GitHub par celui de cette archive, puis poussez les changements. Netlify redéploiera automatiquement le site.

Vos variables d'environnement restent identiques :

```text
WAHOO_CLIENT_ID
WAHOO_CLIENT_SECRET
WAHOO_REDIRECT_URI
SESSION_SECRET
```

L'URL de redirection OAuth ne change pas :

```text
https://VOTRE-SITE.netlify.app/api/callback
```

## Utilisation

1. Ouvrez le site Netlify.
2. Connectez votre compte Wahoo si nécessaire.
3. Cliquez sur **Télécharger tous les FIT**.
4. Gardez l'onglet ouvert jusqu'à la création de l'archive.
5. Le navigateur télécharge `wahoo-fit-export-AAAA-MM-JJ.zip`.

Les fichiers sont nommés ainsi :

```text
2026-07-15T08-30-00Z_Sortie-du-matin_123456.fit
```

## Fonctionnement technique

Pour chaque activité, la Function `/api/fit` :

1. appelle le résumé Wahoo de l'activité ;
2. récupère l'URL du FIT ;
3. télécharge le fichier depuis le CDN Wahoo ;
4. le renvoie au navigateur sans exposer le jeton OAuth.

Le navigateur traite trois activités simultanément puis crée un ZIP non compressé. Le format FIT étant déjà compact, la compression apporterait généralement peu de gain tout en consommant davantage de mémoire et de processeur.

## Limites pratiques

- L'onglet doit rester ouvert pendant tout l'export.
- Une archive contenant plusieurs centaines ou milliers d'activités peut utiliser beaucoup de mémoire dans le navigateur.
- Une activité manuelle ou incomplètement synchronisée peut ne pas posséder de FIT ; elle sera ignorée.
- Si une activité individuelle produit une erreur serveur, l'export s'arrête afin d'éviter de générer silencieusement une archive incomplète.

## Dépannage

### Le bouton reste désactivé

Attendez la fin du chargement de la première page. Il est désactivé lorsque le compte ne contient aucune activité.

### Session expirée

Reconnectez-vous à Wahoo, puis relancez l'export.

### Erreur 404 pour certaines activités

Le comportement est normal lorsqu'aucun FIT n'est associé à l'activité. Ces activités sont comptées comme ignorées.

### L'archive ne se télécharge pas

Vérifiez que votre navigateur n'empêche pas les téléchargements automatiques et que l'onglet dispose de suffisamment de mémoire.
