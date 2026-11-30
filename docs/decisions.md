# Journal des décisions d'architecture (ADR) — Quantis Atrium

Ce document trace les choix techniques structurants pour éviter toute divergence entre modules ou agents.

---

## ADR-001 : Identité produit et stratégie 3D progressive
- **Date** : 2026-11-17
- **Décision** : Nommer le produit **Quantis Atrium** (*« Quantis Atrium — la plateforme 3D pour hôtels et restaurants »*) et délivrer la 3D en 3 niveaux progressifs :
  1. Niveau 1 (Phase 1) : Panoramas 360° reliés par points cliquables (léger, mobile-first).
  2. Niveau 2 (Phase 5) : Scan 3D réaliste (photogrammétrie / Gaussian splatting).
  3. Niveau 3 (Phases 5–6) : Modèle 3D construit (`glTF` + Three.js / React Three Fiber).
- **Raison** : Le Niveau 1 permet de signer et déployer des clients rapidement sur réseau mobile sans bloquer sur le poids des maillages 3D.

## ADR-002 : Monolithe modulaire TypeScript avec Next.js (App Router) & Tailwind CSS
- **Date** : 2026-11-17
- **Décision** : Utiliser Next.js (App Router), React, TypeScript strict et Tailwind CSS comme socle unique site vitrine + back-office + API.
- **Raison** : Un seul langage de bout en bout (schéma SQL, API, front-end, tests), SEO natif pour les fiches publiques et support PWA installable.

## ADR-003 : PostgreSQL autonome + Drizzle ORM + Isolation multi-établissements par RLS
- **Date** : 2026-11-17
- **Décision** : Utiliser PostgreSQL autonome (sans dépendance cloud imposée) avec **Drizzle ORM**, complété par :
  - `establishment_id` obligatoire sur toutes les tables métier d'établissement.
  - Clés étrangères composites `(establishment_id, id)` pour empêcher tout lien inter-établissements (ex. `scenes -> tours`, `hotspots -> scenes`).
  - `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` exécuté sous le rôle applicatif non-privilégié `quantis_app` (`NOBYPASSRLS`).
  - Contexte transactionnel local (`set_config(..., true)` via `withEstablishmentContext()`).
- **Raison** : Isolation garantie au niveau moteur SQL même en cas d'erreur applicative, portable vers tout PostgreSQL managé (Neon, Supabase, Cloud SQL, RDS).

## ADR-004 : Authentification par sessions sécurisées en base et RBAC par établissement
- **Date** : 2026-11-17
- **Décision** : Modéliser dès la Phase 1 les tables `users`, `establishment_members` (`owner`, `manager`, `staff`, `client`) et `sessions` (cookie HTTP-only dont seul le hash SHA-256 est stocké en base ; mots de passe hachés via Argon2id à l'étape 2).
- **Raison** : Contrôle immédiat de révocation de session, support multi-établissements (plan Groupe) et séparation nette entre privilèges de gestion et comptes clients.

## ADR-005 : Visionneuse 360° open source Photo Sphere Viewer
- **Date** : 2026-11-17
- **Décision** : Choisir **Photo Sphere Viewer** pour la visite 360° (Niveau 1).
- **Raison** : API TypeScript moderne, support natif des marqueurs/hotspots, transitions fluides, compatibilité tuiles multi-résolution et intégration propre dans React.

## ADR-006 : Stockage objet abstrait et pipeline progressif des panoramas
- **Date** : 2026-11-17
- **Décision** : Prévoir dès le schéma quatre représentations d'une scène panorama (`fallback_image_key`, `thumbnail_key`, `preview_image_key`, `full_image_key`, plus `tile_manifest_key` optionnel) derrière une interface `StorageAdapter` (stockage local en développement, S3 / Cloudflare R2 en production) avec génération via Sharp.
- **Raison** : Garantir un affichage instantané sur connexion mobile lente tout en gardant un basculement trivial vers un CDN objet en production.

## ADR-007 : Internationalisation isolée dès le premier jour
- **Date** : 2026-11-17
- **Décision** : Français uniquement au lancement, avec tous les libellés centralisés dans `src/i18n/fr.json`.
- **Raison** : Permet d'ajouter l'anglais ultérieurement sans réécrire les composants UI.

## ADR-008 : Normalisation automatique des photos et panoramas en 2:1
- **Date** : 2026-11-17
- **Décision** : Ne jamais rejeter une photo utilisateur pour ratio non-2:1 ou résolution moyenne ; adapter automatiquement les ratios proches (`1.75` à `2.25`) et composer les autres ratios sur un fond flouté harmonieux en `2:1` via Sharp.
- **Raison** : Un hôtelier ou restaurateur ne doit pas gérer de contraintes techniques équirectangulaires ; la plateforme absorbe la mise au format 360°.

## ADR-009 : Activation automatique de l'établissement lors de la publication d'une visite
- **Date** : 2026-11-17
- **Décision** : Lorsqu'un propriétaire ou gérant publie une visite prête sur un établissement en statut `draft`, passer automatiquement l'établissement en `active` (sans toucher aux établissements `suspended`).
- **Raison** : Permet à un nouvel inscrit de publier un lieu de démonstration complet avec lien public et QR code en moins de 30 minutes (critère de sortie Phase 1).

## ADR-010 : Modèle monétaire Phase 2 et abstraction paiement / notifications
- **Date** : 2026-11-17
- **Décision** : Stocker tous les montants en entiers (`price_minor` / `amount_minor`) accompagnés du code devise (`XOF`, `XAF`, `EUR`). Ne stocker que des références opaques d'agrégateur (`provider_reference`, `checkout_url`, `webhook_event_id`) dans `payment_transactions` et des destinataires masqués (`recipient_masked`) dans `notification_logs`.
- **Raison** : Éviter toute erreur d'arrondi flottant et garantir qu'aucun numéro de carte, code PIN ou identifiant brut de paiement mobile ne soit jamais persisté.

## ADR-011 : Commandes QR / à emporter autoritaires et écran cuisine temps réel (SSE)
- **Date** : 2026-11-17
- **Décision** : Recalculer systématiquement les prix, disponibilités et devises côté serveur dans `withEstablishmentContext()` à la création de commande, délivrer un jeton HMAC de suivi sans exposer de PII sur la route publique de suivi, et pousser les mises à jour vers `/espace/cuisine` via Server-Sent Events (SSE) avec repli polling.
- **Raison** : Éviter toute falsification de prix côté client, préserver la confidentialité des numéros de téléphone et offrir un rafraîchissement instantané en cuisine sans infrastructure externe supplémentaire au MVP.

## ADR-012 : Réservations sans surréservation par verrouillage `FOR UPDATE` et suivi HMAC partagé
- **Date** : 2026-11-17
- **Décision** : Verrouiller la ligne cible de `bookable_resources` (`SELECT ... FOR UPDATE`) dans la transaction `withEstablishmentContext()` avant de vérifier les chevauchements horaires `[starts_at, ends_at)` sur les statuts actifs (`pending`, `confirmed`, `seated_or_checked_in`). Réutiliser un utilitaire HMAC-SHA256 commun pour les jetons de suivi de réservation sans exposer de téléphone/e-mail publiquement.
- **Raison** : Empêcher toute double réservation concurrente sur PostgreSQL sans dépendre d'extensions serveur privilégiées (`btree_gist`) tout en supportant les réservations enchaînées (`ends_at == starts_at`).

## ADR-013 : Adaptateur paiement agrégateur (Orange Money, Moov Money, Wave), webhooks idempotents et notifications masquées
- **Date** : 2026-11-17
- **Décision** : Rediriger tout règlement mobile/carte vers un adaptateur agrégateur (`PaymentGatewayAdapter`) sans jamais recevoir ni stocker de numéro de carte, CVV, code PIN ou compte mobile brut. Signer les webhooks par HMAC-SHA256 (`PAYMENT_WEBHOOK_SECRET`), garantir l'idempotence via `webhook_event_id` unique et verrouillage `FOR UPDATE`, et journaliser les envois SMS/WhatsApp français avec `recipient_masked` dans `notification_logs`.
- **Raison** : Respecter la conformité PCI/PII, éviter les doubles validations sur rejeu webhook et permettre de brancher un agrégateur agréé (Wave, CinetPay, PayDunya, FedaPay) sans réécrire le cœur applicatif.

## ADR-014 : Annuaire grand public agrégé et table `reviews` multi-locataires
- **Date** : 2026-11-17
- **Décision** : Remplacer la page d'accueil technique Phase 1 (`/`) par un portail grand public partageant le composant et l'API d'annuaire (`/etablissements` et `GET /api/public/establishments`), calculant dynamiquement les fourchettes de prix réelles (`menu_items` et `bookable_resources`), la couverture 360° publiée et les notes moyennes à partir de `reviews` (`ENABLE + FORCE ROW LEVEL SECURITY`). Les fiches brouillons (`status != 'active'`) et avis masqués (`is_published = false`) restent strictement inaccessibles en lecture publique.
- **Raison** : Respecter les critères de sortie de la Phase 3 (découverte par ville/type/prix/note sans exposition de données internes ni brouillons) tout en conservant une isolation stricte par établissement.

## ADR-015 : Fiche établissement unifiée (`/etablissements/[slug]`), dépôt d'avis direct et modération gérant par masquage
- **Date** : 2026-11-17
- **Décision** : Réutiliser `PublicTourViewer` en mode `embedded` sur `/etablissements/[slug]` aux côtés d'un aperçu de la carte et des ressources réservables (pointant vers `/menu/[slug]` et `/reserver/[slug]`), et publier les avis clients immédiatement par défaut tout en donnant aux rôles `owner`/`manager` (`reviews:moderate`) la possibilité de masquer/republier un avis et d'enregistrer une réponse officielle auditée (`review.moderated`) sans suppression destructive de l'historique.
- **Raison** : Offrir un parcours unifié visite → menu → réservation → avis sans dupliquer le lecteur 360° ni les tunnels de paiement, tout en conservant une piste d'audit claire sur la modération.

## ADR-016 : Modèle livraison multi-locataires (`delivery_zones`, `delivery_drivers`, `deliveries`) et frais calculés côté serveur
- **Date** : 2026-11-17
- **Décision** : Ajouter le mode `delivery` à `service_mode` et isoler strictement `delivery_drivers` et `deliveries` par `establishment_id` (RLS sans lecture publique directe ; seules les `delivery_zones` actives d'établissements actifs sont lisibles publiquement pour afficher frais, seuils et délais sur `/menu/[slug]`). Recalculer systématiquement `delivery_fee_minor` et vérifier `min_order_minor` côté serveur dans la transaction de commande, tout en générant un code de remise OTP à 4 chiffres (`delivery_otp_code`) accessible au client uniquement via le suivi signé par HMAC.
- **Raison** : Empêcher toute manipulation tarifaire côté client ou fuite des adresses clients et numéros de livreurs entre établissements ou sur les routes publiques.

## ADR-017 : Répartition de courses, bus temps réel SSE double canal et preuve de livraison OTP / photo isolée
- **Date** : 2026-11-18
- **Décision** : Isoler la diffusion SSE des livraisons (`delivery-bus.ts`) sur deux canaux distincts (`delivery:est:{establishmentId}` pour le back-office/livreur authentifié et `delivery:order:{orderId}` pour le flux client public vérifié par jeton HMAC). Valider toute preuve de livraison soit par comparaison en temps constant du code OTP client à 4 chiffres, soit par photo optimisée via Sharp en WebP stockée sous `{establishmentId}/deliveries/{deliveryId}/proof.webp` et servie exclusivement via des routes contrôlées (RBAC back-office ou HMAC client), tout en soldant automatiquement la commande associée (`status = 'served'`) sur les deux bus temps réel.
- **Raison** : Garantir qu'aucun client ne puisse écouter les événements ou voir les photos d'un autre client, tout en offrant un suivi instantané et une preuve fiable de remise.

## ADR-018 : Espaces 3D immersifs multi-locataires (`immersive_spaces`, `spatial_pins`), validation binaire et diffusion protégée
- **Date** : 2026-11-18
- **Décision** : Ajouter les tables isolées par établissement `immersive_spaces` et `spatial_pins` (`ENABLE + FORCE ROW LEVEL SECURITY` + clés étrangères composites vers `tours`, `bookable_resources` et `menu_items` avec `ON DELETE SET NULL (col)`), validant les binaires `.glb`, `.gltf` (sans URI externe SSRF ni schéma `file:`/`http:`), `.ply` et `.splat` par inspection d'en-tête et limite de taille (25 Mo), et servant les actifs 3D uniquement via des routes API contrôlées (`/api/establishments/.../asset` avec `spatial:read` et `/api/public/.../asset` limité aux espaces publiés d'établissements actifs, avec variante `?variant=mobile` allégée et en-tête `X-Content-Type-Options: nosniff`).
- **Raison** : Empêcher toute fuite d'actifs 3D en brouillon, prévenir les attaques SSRF ou injections dans les glTF/PLY et supporter simultanément des plans glTF générés ou importés, des nuages/scans 3D et un mode mobile allégé sous Three.js.

## ADR-019 : Studio 3D intégré, exposition grand public (`/3d/[slug]/[spaceSlug]`) et pré-sélection visuelle vers `/reserver/[slug]`
- **Date** : 2026-11-18
- **Décision** : Partager `Viewer3DCanvas` et `PublicSpace3DViewer` entre le Studio back-office (`/espace/3d` et `/espace/3d/[spaceId]` en mode `pickMode`), la fiche établissement (`/etablissements/[slug]#espace-3d`), la page dédiée `/3d/[slug]/[spaceSlug]` et le tunnel de réservation (`/reserver/[slug]?resourceId=...`). Côté réservation, la sélection d'un repère `resource` dans la scène 3D bascule automatiquement le type de ressource (`table`/`room`/`suite`/`lounge`) et déclenche la vérification réelle de disponibilité côté serveur sans naviguer hors du formulaire.
- **Raison** : Éviter de dupliquer le moteur Three.js entre studio, visite publique et sélecteur de table/chambre tout en conservant le contrôle strict de disponibilité avant création de réservation.

## ADR-020 : Socle opérationnel Phase 6.1 (Stocks, Caisse journalière et Planning personnel isolés par RLS)
- **Date** : 2026-11-18
- **Décision** : Ajouter quatre tables strictement privées (sans aucune lecture publique `app_public_read()`) sous `ENABLE + FORCE ROW LEVEL SECURITY` : `inventory_items`, `inventory_movements` (journal append-only), `cash_register_sessions` (index unique partiel garantissant une seule caisse `open` par établissement, clôture recalculant `expected_cash_minor` et `variance_minor` côté serveur à partir des commandes/transactions), et `staff_shifts` (clé étrangère composite vers `establishment_members(establishment_id, user_id)`). Isoler les droits entre consultation (`inventory:read`, `cashier:read`, `schedule:read`) et pilotage (`inventory:manage`, `cashier:manage`, `schedule:manage`).
- **Raison** : Prévenir toute course sur les stocks (`SELECT ... FOR UPDATE`), empêcher l'ouverture de caisses concurrentes ou la manipulation client des écarts de caisse, et garantir que seul un membre actif de l'établissement puisse être planifié.

## ADR-021 : Programme de fidélité multi-locataires (`loyalty_accounts`, `loyalty_transactions`) et analytique agrégée côté serveur
- **Date** : 2026-11-18
- **Décision** : Isoler la fidélité client (`loyalty_accounts` indexé par `(establishment_id, customer_phone)` + `loyalty_transactions` en journal immuable verrouillé via `SELECT ... FOR UPDATE`) sous `ENABLE + FORCE ROW LEVEL SECURITY` sans lecture publique directe. Calculer le palier VIP (`bronze` < 500, `argent` < 1500, `or` < 4000, `platine` >= 4000 points cumulés) sans rétrogradation lors des échanges de points, et agréger les statistiques KPI (`analytics:read`) directement sur PostgreSQL dans `withEstablishmentContext()` sans export de PII.
- **Raison** : Protéger la confidentialité des numéros et soldes clients entre établissements tout en garantissant l'intégrité concurrente des soldes de points et la fiabilité des indicateurs de pilotage.

## ADR-022 : API publique développeurs (`api_keys` SHA-256), marque blanche conditionnée et abonnements SaaS libre-service (`subscriptions`)
- **Date** : 2026-11-18
- **Décision** : Stocker exclusivement l'empreinte SHA-256 hexadécimale (`key_hash`) et le préfixe (`key_prefix`) des clés API développeurs (`qa_live_*`) dans `api_keys` avec affichage du secret en clair une seule fois à la création. Authentifier toute requête `/api/v1/*` en deux temps sans contournement RLS : résolution du `key_hash` sous `withAuthContext()` (`app.auth_lookup = 'true'`), puis bascule dans `withEstablishmentContext(establishmentId)` pour vérifier que l'établissement est `active`, que le plan autorise l'API publique, que le scope requis est présent et pour exposer uniquement les données publiées (`tours`, `immersive_spaces`, `menu_items`, `bookable_resources`). Conditionner les options de marque blanche (`hideQuantisBranding`, `customDomain`) et l'API publique au plan actif géré via `subscriptions` (`establishment:billing`).
- **Raison** : Empêcher toute compromission de secret en base même en cas de lecture non autorisée, conserver une isolation multi-locataires stricte via RLS sur `/api/v1/*` et aligner les droits fonctionnels avec la grille commerciale (`essentiel`, `pro`, `premium_3d`, `groupe`).

## ADR-023 : Adaptateur stockage objet S3 / Cloudflare R2 (SigV4 natif), PWA multi-tenant et création multi-établissements Groupe
- **Date** : 2026-11-20
- **Décision** : Implémenter `S3StorageAdapter` (`src/lib/storage/s3.ts`) via signature AWS4-HMAC-SHA256 native (`node:crypto` + `fetch`) sans dépendance SDK externe, activable par `STORAGE_DRIVER=s3|r2`, tout en conservant le passage par `/api/media/*` lorsque `STORAGE_CDN_URL` n'est pas défini. Compléter la PWA (`manifest.webmanifest`, icônes PNG `192`/`512`/`maskable`/`apple-touch-icon`, `public/sw.js`, `/offline`) en interdisant strictement le cache Service Worker des routes `/api/*` ou données authentifiées. Exposer `POST /api/establishments` pour la création d'établissements supplémentaires sous `withOnboardingContext()` réservée aux propriétaires disposant d'un forfait `groupe` (`multiEstablishmentEnabled`).
- **Raison** : Permettre un déploiement cloud R2/S3 léger et portable sans fuite entre locataires dans le cache navigateur ni rupture de la politique RLS lors de l'ouverture de nouveaux sites d'un même groupe hôtelier.

## ADR-024 : Identité visuelle « Obsidian & Champagne », expériences invités immersives et cockpit exécutif unifié (`WorkspaceShell`)
- **Date** : 2026-11-29
- **Décision** : Déployer une refonte visuelle intégrale sur toute la plateforme autour d'une typographie éditoriale chargée côté navigateur (`Cormorant Garamond` pour `.font-display`, `Plus Jakarta Sans` pour l'interface et `JetBrains Mono` pour les codes/tarifs, sans dépendance réseau lors de `next build`), de surfaces architecturales obsidienne/champagne (`.qa-obsidian-stage`, `.qa-luxury-card`, `.qa-gold-btn`, animations HUD flottantes) et d'une barre de navigation publique vitrée (`SiteHeaderClient`) avec tiroir mobile. Unifier l'ensemble des 15 écrans partenaires `/espace/*` sous un layout exécutif unique (`src/app/espace/layout.tsx` + `WorkspaceShell`) combinant barre latérale fixe filtrée par RBAC, barre de commande supérieure collante avec sélecteur multi-établissements (`EstablishmentSwitcher`) et en-têtes de modules obsidienne cohérents, tout en modernisant tous les parcours invités (`/visite/[qrCodeSlug]`, `/3d/[slug]/[spaceSlug]`, `/menu/[slug]` avec barre panier mobile flottante, `/reserver/[slug]`, `/paiement/[transactionId]`, `/suivi/[slug]/[orderId]`).
- **Raison** : Offrir une expérience digne de l'hôtellerie et de la gastronomie de prestige sur chaque écran (vitrine, parcours client et back-office SaaS), supprimer les en-têtes redondants entre sous-modules et conserver des builds hors-ligne reproductibles.

## ADR-025 : Continuité d'identité client en 1 clic, liaison réservation-table et Espace Conciergerie Client isolé sous RLS
- **Date** : 2026-11-29
- **Décision** : Propager la session utilisateur (`getServerSession`) et le contexte client par établissement (`getClientContextForEstablishment` sous `withPublicReadContext(..., userId)`) vers `/reserver/[slug]`, `/menu/[slug]` et `/etablissements/[slug]`. Enregistrer automatiquement le premier numéro `phone` saisi lors d'une réservation ou d'une commande sur `users.phone` s'il était vide, pré-remplir automatiquement le champ `tableLabel` du menu digital à partir de la réservation active du client dans l'établissement, remplacer les champs redondants par une carte d'identité express modifiable à la demande, et transformer `/espace` pour les comptes `client` en un tableau de bord personnel (`ClientConciergeDashboard` + `PATCH /api/auth/me`) exposant uniquement leurs réservations et commandes (`customer_user_id = app_current_user_id()`).
- **Raison** : Éliminer toute ressaisie frustrante (nom, e-mail, téléphone, numéro de table réservée) pour un client connecté tout en préservant strictement le cloisonnement PostgreSQL RLS sans nouvelle table ni exposition inter-clients.







