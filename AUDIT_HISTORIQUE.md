# Audit initial — ISM Participants v2

Date : 21 décembre 2026

## Verdict

Cette archive est un prototype fonctionnel de gestion de contacts et de campagnes e-mail, pas encore le système complet de gestion du Cabinet ISM-Cameroun décrit dans le cahier des charges. Elle ne doit pas être déployée en production ni utilisée avec les données réelles des participants avant les corrections bloquantes et les tests d'intégration.

## Conformité au cahier des charges

| Domaine demandé | État dans l'archive | Observation |
|---|---|---|
| Gestion des participants | Partiel | Fiches simples : identité, naissance, e-mail, téléphone, entreprise, ville, pays. |
| Inscriptions individuelles et entreprises gérées en interne par ISM | Absent | Aucun module d'inscription ni de dossier d'inscription. Pas d'auto-inscription client, ce qui respecte la contrainte V1, mais le traitement interne demandé manque. |
| CRM entreprises et prospects | Absent | L'entreprise est un simple champ texte dans la fiche participant. |
| Formations et sessions de séminaires | Absent | Pas de catalogue, calendrier, lieu, formateur, capacité ou statut de session. |
| Présences, évaluations et attestations | Absent | Aucun suivi de participation, résultat ou génération d'attestation. |
| Conseil et missions | Absent | Aucun dossier client, mission, échéance ou livrable. |
| Finances, factures et paiements | Absent | Aucun module financier ni suivi XAF. |
| Comptes et rôles | Partiel | Quatre rôles codés en dur ; création de comptes par l'administrateur, mais pas de gestion complète des comptes. |
| E-mails ciblés | Partiel | Campagnes et sélection de destinataires présentes ; identité Gmail autorisée non vérifiée de façon certaine. |
| Import de fichiers | Partiel | Import CSV, XLSX et DOCX ; aucun export PDF/Excel identifié. |
| Tableau de bord et journal | Partiel | Quelques compteurs et 20 dernières actions, sans rapports métier complets. |
| Documents confidentiels | Absent | Pas de stockage privé, de liens temporaires ni de journal d'accès documentaire. |
| Interface française, web responsive, XAF | Partiel | Interface française simple et adaptable ; pas de gestion métier XAF ni d'expérience applicative aboutie. |

## Défauts techniques et sécurité relevés

### Bloquants ou importants

1. **Connexion impossible dans la version d'origine :** `server.js` appelle `res.cookie(...)`, mais Express ne fournit pas cette méthode sans middleware comme `cookie-parser`. Le paquet n'est pas installé. Le navigateur ne reçoit donc pas correctement le cookie de session.
2. **Protection CSRF absente :** les formulaires de modification, suppression, campagnes, utilisateurs et réglages n'ont pas de jeton CSRF dédié. `SameSite=Lax` aide, mais ne remplace pas une protection complète.
3. **Compte Gmail non garanti :** `login_hint` suggère `cabinetismcameroun@gmail.com` à Google mais ne force pas l'authentification de ce compte. Le serveur ne vérifie pas l'adresse du compte Google réellement autorisé.
4. **Tests d'intégration impossibles avec l'archive seule :** aucun environnement PostgreSQL ni identifiants de test ne sont fournis. Le code peut être vérifié syntaxiquement, mais pas certifié en fonctionnement de bout en bout.
5. **Gestion des utilisateurs incomplète :** une adresse e-mail déjà utilisée est ignorée silencieusement (`ON CONFLICT DO NOTHING`) alors que l'application journalise quand même « Compte créé ».
6. **Validation serveur incomplète :** les champs de participant, dates, longueurs et formats ne sont pas tous validés avant insertion en base.
7. **Envoi de campagnes à fiabiliser :** l'aperçu montre un seul exemple personnalisé ; le nombre de destinataires affiché peut différer du nombre réellement mis en file (par exemple à cause des désabonnements). La reprise après arrêt et les envois concurrents doivent être testés.

### Autres limites

- Pas de mécanisme complet de récupération/changement de mot de passe.
- Limitation des tentatives de connexion stockée en mémoire, donc réinitialisée au redémarrage et non partagée entre plusieurs instances.
- Pas de gestion avancée des consentements, de la provenance des contacts ou de lien public de désinscription.
- Pas de sauvegarde automatisée, de politique de rétention ou de procédure de restauration fournie dans le projet.
- L'interface est générée directement dans `server.js` et `modules.js` ; il n'y a pas de frontend séparé, de tests automatisés ou de pipeline de déploiement.

## Corrections déjà appliquées dans cette archive auditée

- Remplacement de l'appel `res.cookie` non disponible par un en-tête `Set-Cookie` explicite avec `HttpOnly`, `SameSite=Lax`, durée de session de huit heures et `Secure` en production.
- Effacement du cookie dans le navigateur lors de la déconnexion.
- Ajout d'en-têtes de sécurité : protection contre le MIME sniffing, l'intégration en iframe, politique de référent, permissions navigateur, CSP restrictive, absence de cache et HSTS en production.
- Fermeture explicite des balises HTML du document.
- Vérification de syntaxe Node.js réussie pour `server.js` et `modules.js`, et vérification d'intégrité de l'archive ZIP réussie.

## Ce qui reste obligatoire avant production

1. Ajouter une vraie protection CSRF à tous les formulaires et actions sensibles.
2. Vérifier côté serveur que le compte Google autorisé est exactement `cabinetismcameroun@gmail.com` ; ne pas se fier à `login_hint`.
3. Corriger la gestion des doublons d'utilisateurs et renforcer les validations serveur.
4. Reconcevoir le modèle de données autour des entreprises, prospects, formations, sessions, inscriptions individuelles/entreprises, participants, présences, évaluations, attestations, missions, factures et paiements, selon les besoins validés.
5. Définir les permissions par rôle et par action, avec journalisation des opérations sensibles.
6. Ajouter exports, sauvegardes/restauration, tests automatisés et tests réels avec PostgreSQL et Gmail de test.
7. Effectuer une revue de sécurité et un test complet avant toute migration de données réelles.

## Limite de cet audit

Cet audit porte sur les six fichiers présents dans l'archive fournie. Il n'existe ni interface externe, ni configuration de déploiement, ni base de données de démonstration dans le ZIP. La vérification syntaxique ne vaut pas validation fonctionnelle, sécurité certifiée ou homologation de production.
