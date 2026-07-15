# Wahoo FIT Exporter — V1

Cette V1 permet de :

- connecter un compte Wahoo via OAuth 2.0 ;
- conserver les jetons dans un cookie HttpOnly chiffré ;
- renouveler automatiquement le jeton d'accès ;
- afficher l'historique Wahoo avec pagination ;
- se déconnecter.

Elle ne télécharge pas encore les fichiers FIT : cette fonction arrivera en V2.

## 1. Créer l'application Wahoo

Dans le portail développeur Wahoo, créez une application web **confidentielle**.

Configurez l'URL de redirection avec l'adresse définitive de votre site :

```text
https://VOTRE-SITE.netlify.app/api/callback
```

Scopes demandés par l'application :

```text
user_read workouts_read offline_data
```

Notez le `Client ID` et le `Client Secret`.

## 2. Déployer sur Netlify sans rien installer

### Méthode recommandée : GitHub

1. Décompressez ce projet.
2. Créez un dépôt GitHub et importez tous les fichiers en conservant l'arborescence.
3. Dans Netlify : **Add new project → Import an existing project → GitHub**.
4. Choisissez le dépôt.
5. Netlify détectera `netlify.toml`; aucun build command n'est nécessaire.
6. Déployez une première fois afin d'obtenir l'URL du site.

### Méthode par glisser-déposer

Le glisser-déposer simple de Netlify ne déploie généralement que les fichiers statiques. Comme cette application utilise des Netlify Functions, passez plutôt par un dépôt Git connecté à Netlify.

## 3. Ajouter les variables d'environnement

Dans Netlify :

**Project configuration → Environment variables**

Ajoutez :

```text
WAHOO_CLIENT_ID       votre Client ID Wahoo
WAHOO_CLIENT_SECRET   votre Client Secret Wahoo
WAHOO_REDIRECT_URI    https://VOTRE-SITE.netlify.app/api/callback
SESSION_SECRET        une longue chaîne aléatoire d'au moins 32 caractères
```

Pour `SESSION_SECRET`, vous pouvez utiliser plusieurs mots et caractères aléatoires, par exemple une chaîne de 50 à 80 caractères. Ne la publiez jamais dans GitHub.

Après l'ajout ou la modification des variables, relancez un déploiement Netlify.

## 4. Mettre à jour Wahoo

Vérifiez que l'URL de redirection enregistrée dans le portail Wahoo est **strictement identique** à `WAHOO_REDIRECT_URI`, protocole et chemin compris :

```text
https://VOTRE-SITE.netlify.app/api/callback
```

## 5. Tester

1. Ouvrez l'URL Netlify.
2. Cliquez sur **Se connecter à Wahoo**.
3. Autorisez l'application.
4. L'historique doit apparaître.

## Dépannage

### « Variable d'environnement manquante »

Une variable n'est pas configurée dans Netlify, ou le site n'a pas été redéployé après son ajout.

### Erreur de redirect URI

L'URL configurée dans Wahoo et la valeur `WAHOO_REDIRECT_URI` doivent être identiques.

### La connexion réussit mais les activités ne s'affichent pas

Vérifiez que les scopes `user_read` et `workouts_read` ont été autorisés. Wahoo indique que l'absence de `user_read` peut provoquer une réponse 403.

## Sécurité

- Le `Client Secret` reste dans les variables serveur Netlify.
- Les jetons OAuth ne sont pas stockés dans `localStorage`.
- Le cookie de session est `HttpOnly`, `Secure`, `SameSite=Lax` et chiffré avec AES-256-GCM.
- Un paramètre OAuth `state` protège le callback contre les requêtes forgées.

## Limites de la V1

- aucun téléchargement FIT ;
- les identifiants numériques de type d'activité ne sont pas encore convertis en libellés ;
- aucune base de données ;
- une seule session par navigateur.
