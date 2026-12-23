# ISM Gestion — contrôle avant déploiement

## Corrections appliquées dans cette version

- Ajout d'un contrôle de santé `/health` avec vérification PostgreSQL.
- Configuration Render Blueprint (`render.yaml`) et écoute sur `0.0.0.0:$PORT`.
- Vérification d'origine sur toutes les requêtes de modification pour bloquer les POST intersites (protection CSRF).
- Durcissement du contrôle des entrées participants et utilisateurs ; les doublons de comptes remontent désormais une erreur au lieu d'être ignorés.
- Mot de passe initial et nouveaux comptes : minimum 12 caractères.
- Vérification OAuth Google avec scope `openid email`, état aléatoire à usage unique et expiration de 10 minutes.
- Vérification stricte de l'adresse `cabinetismcameroun@gmail.com` et du statut e-mail vérifié avant de conserver le jeton Gmail.
- Conservation du chiffrement AES-GCM du jeton de renouvellement.
- Les messages restés `en_cours` lors d'un redémarrage passent en échec à vérifier ; ils ne sont pas relancés automatiquement.
- Fiabilisation du fuseau `Africa/Douala` pour le calendrier des anniversaires.
- Documentation d'exploitation, variables d'environnement et procédure Render.
- Suppression des catégories de modèles liées aux formations et séminaires conformément au périmètre retenu.

## Contrôles effectués

- `node --check server.js`
- `node --check modules.js`
- Contrôle du contenu du ZIP source et de la structure du projet.

## À faire obligatoirement dans l'environnement Render

- Vérifier la création PostgreSQL et la route `/health`.
- Tester connexion/déconnexion et les quatre rôles.
- Tester création, modification, suppression et import de participants avec un petit fichier fictif.
- Tester les anniversaires avec des fiches fictives, envoi manuel puis automatique désactivé/activé.
- Autoriser Gmail et confirmer que seul `cabinetismcameroun@gmail.com` est accepté.
- Envoyer un e-mail de test, contrôler la file et les statuts Gmail.
- Configurer les sauvegardes et effectuer un test de restauration.

## Limite

Aucun accès à une instance PostgreSQL Render ni aux secrets OAuth Gmail du Cabinet n'est disponible dans cet environnement. Le test d'intégration réel n'a donc pas été exécuté. Cette archive est préparée pour le déploiement et la recette, mais ne doit pas être présentée comme homologuée production avant les tests ci-dessus.
