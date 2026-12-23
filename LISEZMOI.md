# ISM Gestion

Application web interne du Cabinet ISM-Cameroun pour la gestion des fiches participants, l'import de contacts, les modèles et campagnes e-mail, les anniversaires, les comptes utilisateurs et le journal d'activité.

## Périmètre de cette version

Cette version ne contient volontairement pas les modules Formations/Séminaires, Attestations, Missions de conseil, Facturation ni Suivi des paiements. Les inscriptions et fiches sont gérées en interne par le Cabinet ; aucun portail d'auto-inscription publique n'est fourni.

## Prérequis

- Node.js 20 ou supérieur
- PostgreSQL 14 ou supérieur
- Une URL de connexion PostgreSQL accessible depuis le serveur

## Lancement local

```bash
npm ci
npm run check
```

Définir les variables d'environnement avant le démarrage :

- `DATABASE_URL` : chaîne PostgreSQL
- `ADMIN_EMAIL` : adresse du premier administrateur, créée uniquement si la table users est vide
- `ADMIN_PASSWORD` : mot de passe initial d'au moins 12 caractères
- `NODE_ENV=production` en production
- `BASE_URL` : URL publique complète, sans slash final, par exemple `https://ism-gestion.onrender.com`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` : identifiants OAuth Google (facultatifs tant que Gmail n'est pas utilisé)
- `ENC_KEY` : clé secrète d'au moins 32 caractères pour chiffrer le jeton Gmail
- `SEND_MS` : intervalle du worker d'e-mails en millisecondes (facultatif, défaut 20000)

Puis :

```bash
npm start
```

L'application écoute sur `0.0.0.0` et respecte le port `PORT` fourni par l'hébergeur. Le contrôle de santé `GET /health` vérifie également la connexion PostgreSQL.

## Premier administrateur

Au premier démarrage uniquement, si aucun compte n'existe, l'application crée le compte défini par `ADMIN_EMAIL` et `ADMIN_PASSWORD`. Les démarrages suivants ne réinitialisent pas ce mot de passe. Conserver ces identifiants dans un gestionnaire de mots de passe.

## Gmail et campagnes

1. Dans Google Cloud, activer l'API Gmail et configurer l'écran de consentement OAuth.
2. Créer un client OAuth de type application Web.
3. Ajouter exactement `https://VOTRE-DOMAINE/gmail/callback` comme URI de redirection autorisée.
4. Définir `BASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` et `ENC_KEY` dans l'environnement du service.
5. Se connecter à ISM Gestion en administrateur, ouvrir Gmail puis autoriser le compte `cabinetismcameroun@gmail.com`.

Le serveur vérifie l'adresse Google retournée et son statut vérifié avant d'enregistrer le jeton de renouvellement. Le jeton est chiffré avec AES-256-GCM. Le scope demandé est limité à l'envoi Gmail. La limite applicative est de 400 e-mails acceptés sur une fenêtre glissante de 24 heures ; les quotas Google peuvent être plus restrictifs.

Après connexion, effectuer un essai vers une adresse interne avant toute campagne réelle. Vérifier les désabonnements et les destinataires avant de confirmer un envoi.

## Anniversaires

Le module utilise la date de naissance des participants et le fuseau `Africa/Douala`. L'envoi automatique est désactivé par défaut et configurable par un administrateur. Les envois manuels restent disponibles aux rôles autorisés. Un participant sans adresse e-mail ou désabonné ne reçoit aucun message.

## Sécurité et exploitation

- Mots de passe stockés sous forme de dérivés scrypt salés.
- Sessions aléatoires, cookies HttpOnly/SameSite et Secure en production.
- Vérification de l'origine des requêtes de modification contre les attaques CSRF.
- En-têtes de sécurité et absence de mise en cache des pages privées.
- Contrôles de rôle côté serveur.
- Les envois interrompus restent en échec à vérifier dans Gmail ; ils ne sont pas renvoyés automatiquement afin d'éviter les doublons.
- Configurer des sauvegardes PostgreSQL régulières et tester une restauration. Render ne remplace pas une stratégie de sauvegarde.
- Ne jamais committer les secrets, fichiers `.env`, exports de participants ou jetons Gmail dans Git.

## Déploiement Render

Le fichier `render.yaml` décrit le service web et la base PostgreSQL. Depuis Render :

1. Créer un dépôt GitHub privé et y pousser le contenu de ce dossier à la racine.
2. Dans Render, créer un Blueprint et connecter ce dépôt.
3. Vérifier les services proposés et les coûts des plans avant validation.
4. Renseigner `ADMIN_EMAIL`, `ADMIN_PASSWORD` et `BASE_URL` dans les variables demandées. `BASE_URL` doit être l'URL HTTPS définitive du service.
5. Laisser Render provisionner PostgreSQL et le service web.
6. Vérifier `https://VOTRE-DOMAINE/health` : la réponse attendue est un JSON avec `status: ok` et `database: connected`.
7. Configurer ensuite OAuth Google avec l'URL `/gmail/callback`, puis autoriser le compte Gmail attendu.

Si le domaine Render change, mettre à jour `BASE_URL` et l'URI de redirection OAuth Google.

## Limites de validation

`npm run check` valide la syntaxe JavaScript. Un déploiement réel nécessite encore de vérifier les identifiants PostgreSQL, l'authentification, les imports et les envois Gmail sur l'environnement Render. Ne pas importer de données réelles ni lancer de campagne générale avant ces tests de recette.
