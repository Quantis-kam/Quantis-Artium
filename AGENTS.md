# Règles du projet — Quantis Atrium

> **Quantis Atrium — la plateforme 3D pour hôtels et restaurants**
> Ce fichier fait foi pour tous les agents et développeurs travaillant dans ce dépôt. Relis-le avant toute modification.

## 1. Vision et périmètre produit

- **Produit** : plateforme SaaS multi-établissements pour hôtels et restaurants.
- **Niveaux 3D progressifs** :
  - **Niveau 1 (Phase 1)** : visites 360° (panoramas équirectangulaires reliés par points cliquables, léger, compatible mobile).
  - **Niveau 2 (Phase 5)** : scan 3D réaliste (photogrammétrie / Gaussian splatting).
  - **Niveau 3 (Phases 5–6)** : modèle 3D construit (`glTF` compressé avec Three.js / React Three Fiber, plan de salle / choix de table ou chambre).
- **Phase active** : Phases 1 à 6 validées (Module 6.3 validé). Prêt pour stabilisation build production & déploiement.

## 2. Stack technique imposée

- **Langage unique** : TypeScript strict (`"strict": true`), du schéma de base de données jusqu'au front-end.
- **Front-end & Back-office** : Next.js (App Router), React, Tailwind CSS, PWA.
- **Base de données** : PostgreSQL autonome + **Drizzle ORM** (`drizzle-orm` / `drizzle-kit`), avec isolation stricte par établissement (Row-Level Security + clés étrangères composites).
- **Authentification** : sessions HTTP-only sécurisées en base (`sessions` avec hash SHA-256 du jeton) + mots de passe hachés via Argon2id.
- **Visite 360° (Niveau 1)** : `Photo Sphere Viewer` (marqueurs/hotspots, transition fluide, support tuiles/multi-résolution).
- **Stockage médias** : adaptateur de stockage abstrait (disque local en développement, compatible S3 / Cloudflare R2 en production), traitement Sharp (miniatures, WebP progressif, image de secours légère).
- **Validation** : `zod` pour toutes les entrées API, variables d'environnement et formulaires.
- **Tests** : `Vitest` (unitaires + intégration PostgreSQL réelle).
- **Langue** : français uniquement au départ ; **tous les textes visibles de l'interface doivent être isolés dans `src/i18n/fr.json`**.

## 3. Ordre strict d'implémentation

Respecte systématiquement cet ordre pour chaque module :
1. **Schéma de données, contraintes et permissions (RBAC + RLS)**
2. **Couche d'accès aux données et validation (`zod`)**
3. **Routes API / Server Actions**
4. **Écrans UI (textes depuis `src/i18n/fr.json`)**
5. **Tests automatiques + vérification visuelle dans le navigateur**

Ne passe jamais à l'étape ou au module suivant sans validation explicite de l'utilisateur.

## 4. Règles strictes d'isolation multi-établissements (Multi-Tenant)

- Toute table appartenant à un établissement **DOIT** contenir une colonne `establishment_id uuid NOT NULL` référençant `establishments(id)`.
- Toute table liée à un établissement **DOIT** activer `ENABLE ROW LEVEL SECURITY` et `FORCE ROW LEVEL SECURITY` dans PostgreSQL.
- L'application exécute ses requêtes avec un rôle PostgreSQL non-privilégié (`NOBYPASSRLS`) via `withEstablishmentContext()` ou `withPublicReadContext()` (jamais de requêtes ad hoc contournant le contexte).
- Le contexte SQL utilise `set_config('app.current_establishment_id', ..., true)` **dans une transaction** (`is_local = true`) pour éviter toute fuite entre connexions du pool.
- Les relations intra-établissement (ex. `scenes -> tours`, `hotspots -> scenes`) utilisent des clés étrangères composites incluant `establishment_id`.

## 5. Interdits absolus (Sécurité & Qualité)

- **NE JAMAIS** stocker de numéro de carte bancaire, CVV, date d'expiration ou identifiant brut de paiement mobile dans la base, les logs ou le front-end.
- **NE JAMAIS** stocker de mot de passe en clair ni de jeton de session brut en base de données.
- **NE JAMAIS** exposer de données d'un autre établissement ou d'un brouillon (`is_published = false`) sur une route publique.
- **NE JAMAIS** écrire de chaînes de texte d'interface en dur dans les composants JSX/TSX : utiliser `src/i18n/fr.json`.
- **NE JAMAIS** modifier des tables, routes ou écrans hors du périmètre de la phase en cours sans validation.
- **TOUJOURS** consigner tout choix d'architecture structurant dans `docs/decisions.md`.

## 6. Commandes de référence

- `npm run db:local:start` : démarre l'instance PostgreSQL locale autonome (port `54322` par défaut) et initialise les rôles.
- `npm run db:migrate` : applique les migrations Drizzle et les politiques RLS.
- `npm run db:seed` : insère les établissements et données de démonstration.
- `npm run typecheck` : vérifie les types TypeScript (`tsc --noEmit`).
- `npm run lint` : exécute ESLint.
- `npm run test` : lance la suite Vitest (unitaires + intégration) sur une base PostgreSQL **de test dédiée** (port `54323`, créée, migrée et remplie automatiquement), jamais sur la base de développement.
- `npm run db:seed:showcase` : ajoute à la base de développement la démo commerciale « Atrium Lodge » (visite 360° à photos réelles, `/visite/atrium-lodge`).
- `npm run dev` : démarre le serveur Next.js en développement.

