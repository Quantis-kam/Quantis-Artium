# Feuille de route — Quantis Atrium

> **Quantis Atrium — la plateforme 3D pour hôtels et restaurants**

## Les 7 phases (progression conditionnée par critère de sortie)

| Phase | Livrables principaux | Critère de sortie |
| :--- | :--- | :--- |
| **0. Cadrage et démo** | Nom, maquettes, schéma de données, 3 à 5 lieux de démonstration, liste premiers prospects | Démo cliquable présentable à un hôtelier ou restaurateur |
| **1. Fondations et visite 360°** *(validée)* | Comptes et rôles, espace isolé par établissement, envoi de panoramas + miniatures, éditeur de points cliquables, page publique (lien, QR code), demande de capture | Un lieu de démonstration est publié en moins de 30 minutes ; un client peut demander à être capturé |
| **2. Commande, réservation et paiement** *(validée)* | Menu, panier, commande QR code & à emporter, réservation table/chambre, disponibilités, Orange Money / Moov Money / Wave, SMS & WhatsApp FR, écran cuisine | Premiers clients réels qui encaissent en ligne (MVP vendable) |
| **3. Site grand public** *(validée)* | Annuaire des établissements, recherche ville/type/prix, fiches avec visite 360°, avis, réservation et commande en ligne | Un client trouve un lieu, le visite et réserve sans téléphoner |
| **4. Livraison** *(validée)* | Zones et frais, répartition des courses, application livreur, suivi en temps réel, preuve de livraison | 100 livraisons réelles sans intervention manuelle |
| **5. 3D immersive** *(validée)* | Scan 3D (photogrammétrie / Gaussian splatting), vue maquette, plan de salle 3D (glTF / Three.js), mode mobile allégé | Chargement < 5 s en 4G, fluide sur smartphone milieu de gamme |
| **6. Gestion et croissance** *(validée)* | Stocks, caisse, planning personnel, fidélité, statistiques, API publique, marque blanche, abonnement libre-service | 20 établissements payants |

## Découpage de la Phase 1 *(terminée)*

1. **Étape 1 *(validée)*** : Schéma de données multi-établissements, isolation PostgreSQL (RLS + clés composites), matrice de permissions RBAC, jeu de données de démonstration et tests d'isolation.
2. **Étape 2 *(validée)*** : Authentification et rôles (`owner`, `manager`, `staff`, `client`), inscription/connexion, gestion des membres de l'établissement.
3. **Étape 3 *(validée)*** : Envoi de panoramas 360° avec adaptation automatique 2:1, génération progressive WebP via Sharp et stockage abstrait.
4. **Étape 4 *(validée)*** : Éditeur de visites et points cliquables (`Photo Sphere Viewer`).
5. **Étape 5 *(validée)*** : Page publique partageable (lien + QR code) et formulaire de demande de capture.

## Découpage de la Phase 2 *(terminée)*

1. **Module 2.1 *(validé)*** : Schéma complet Phase 2 (menu, commandes, réservations, transactions agrégateur, notifications), politiques RLS, RBAC étendu, gestion du menu et carte publique QR code.
2. **Module 2.2 *(validé)*** : Panier client, passage de commande sur place (QR code table) / à emporter et écran cuisine temps réel.
3. **Module 2.3 *(validé)*** : Ressources réservables (tables & chambres), gestion des disponibilités, réservations en ligne et planning back-office.
4. **Module 2.4 *(validé)*** : Paiements mobiles via adaptateur agrégateur (Orange Money, Moov Money, Wave) + webhooks signés et notifications SMS / WhatsApp en français.

## Découpage de la Phase 3 *(terminée)*

1. **Module 3.1 *(validé)*** : Schéma des avis clients (`reviews` + RLS/RBAC), API publique de recherche (`GET /api/public/establishments`), page annuaire `/etablissements` et vitrine grand public `/`.
2. **Module 3.2 *(validé)*** : Fiche établissement unifiée (`/etablissements/[slug]`) combinant visite 360°, carte, réservation et avis vérifiés + dépôt d'avis public et modération/réponse gérant (`/espace/avis`).

## Découpage de la Phase 4 *(terminée)*

1. **Module 4.1 *(validé)*** : Schéma livraison (`delivery_zones`, `delivery_drivers`, `deliveries` + `service_mode = 'delivery'` + RLS/RBAC), gestion des zones et livreurs (`/espace/livraison`) et commande client en livraison avec frais autoritaires + code de remise OTP.
2. **Module 4.2 *(validé)*** : Répartition des courses, application livreur (`/espace/livreur`), suivi client temps réel (SSE) et preuve de livraison (code OTP / photo).

## Découpage de la Phase 5 *(terminée)*

1. **Module 5.1 *(validé)*** : Schéma des espaces 3D immersifs et repères spatiaux (`immersive_spaces`, `spatial_pins` + RLS/RBAC), validation binaire `.glb`/`.gltf`/`.ply`/`.splat`, routes API protégées et publiques, et visionneuse unifiée Three.js (`Viewer3DCanvas` : vue maquette, vue immersion, mode mobile allégé).
2. **Module 5.2 *(validé)*** : Studio 3D back-office (`/espace/3d`), placement interactif de repères sur le modèle 3D, pages grand public (`/3d/[slug]/[spaceSlug]` et onglet 3D sur `/etablissements/[slug]`) et choix visuel 3D de table/chambre vers `/reserver/[slug]`.

## Découpage de la Phase 6 *(terminée)*

1. **Module 6.1 *(validé)*** : Gestion opérationnelle back-office — stocks et mouvements (`inventory_items`, `inventory_movements`), caisse & clôtures (`cash_register_sessions`) et planning du personnel (`staff_shifts`), sous isolation RLS/RBAC et interface `/espace/gestion`.
2. **Module 6.2 *(validé)*** : Fidélité clients (`loyalty_accounts`, `loyalty_transactions`) et tableau de bord statistiques & KPI d'activité (`/espace/fidelite`, `/espace/statistiques`).
3. **Module 6.3 *(validé)*** : API publique développeurs (clés hachées SHA-256), marque blanche avancée et abonnement libre-service (plans `essentiel` / `pro` / `premium_3d` / `groupe`).

## Plans commerciaux (post-pilotes)

- **Essentiel** : visite 360° limitée, menu QR code, réservations.
- **Pro** : commande en ligne, livraison, paiements mobiles, statistiques.
- **Premium 3D** : scan 3D, plan de salle 3D, marque blanche, support prioritaire.
- **Groupe** : multi-établissements (création d'établissements depuis `/espace` jusqu'à 25 sites), API publique, rôles avancés.
- **Production** : adaptateur de stockage cloud S3 / Cloudflare R2 (`STORAGE_DRIVER=s3|r2`), PWA installable (`manifest.webmanifest`, icônes, `sw.js`, `/offline`) et build Next.js validé (`npm run build`).
- **Revenus additionnels** : commission légère sur paiements + forfait « capture » sur site.

