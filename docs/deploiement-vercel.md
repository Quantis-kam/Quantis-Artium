# Déploiement sur Vercel

Quantis Atrium se déploie sur Vercel tel quel (`next build`, fonctions Node.js).
Trois services externes sont nécessaires, car une fonction Vercel n'a ni disque
inscriptible ni processus permanent :

| Besoin | Service conseillé | Pourquoi |
| --- | --- | --- |
| PostgreSQL | **Neon**, région `aws-eu-central-1` (Francfort) | RLS, rôles, LISTEN/NOTIFY, pooler intégré |
| Médias (panoramas, photos de plats) | **Vercel Blob privé** (ou **Cloudflare R2** / S3) | le disque des fonctions est en lecture seule |
| Hébergement | **Vercel**, région `cdg1` (Paris, dans `vercel.json`) | proche de la base et de l'Afrique de l'Ouest |

Supabase convient aussi pour la base (pooler « Supavisor » en mode transaction +
connexion directe pour le temps réel).

## 1. Base de données (Neon)

1. Créer un projet Neon (PostgreSQL 16 ou plus), région Francfort.
2. Récupérer deux chaînes de connexion du rôle propriétaire (`neondb_owner`) :
   - **directe** (hôte sans `-pooler`) ;
   - **poolée** (hôte avec `-pooler`).
3. Depuis la machine de développement, créer le rôle applicatif sans
   `BYPASSRLS`, appliquer les migrations + politiques RLS, et (optionnel) les démos :

   ```bash
   DATABASE_ADMIN_URL="<URL directe du propriétaire>?sslmode=require" \
   APP_DB_PASSWORD="<mot de passe long et aléatoire>" \
   SEED_DEMO_PASSWORD="<mot de passe des comptes démo>" \
   STORAGE_DRIVER=r2 STORAGE_S3_ENDPOINT=… STORAGE_S3_BUCKET=… \
   STORAGE_S3_ACCESS_KEY_ID=… STORAGE_S3_SECRET_ACCESS_KEY=… \
   npm run db:setup:remote -- --seed --showcase
   ```

   `--showcase` envoie les photos des démos (Atrium Lodge, Atrium Grill) vers
   R2 : les variables de stockage doivent donc être celles de la production.
   Sans `--seed` / `--showcase`, seules la structure et les droits sont créés.

4. Construire les URL de l'application avec le rôle `quantis_app` :
   - `DATABASE_URL` = hôte **poolé**, utilisateur `quantis_app` ;
   - `DATABASE_REALTIME_URL` = hôte **direct**, utilisateur `quantis_app`
     (LISTEN ne fonctionne pas à travers un pooler en mode transaction).

   Ajouter `?sslmode=require` aux deux.

L'isolation par établissement est conservée : le contexte RLS est posé par
`set_config(…, true)` à l'intérieur de chaque transaction, ce qui reste sûr avec
un pooler en mode transaction.

## 2. Stockage des médias (Vercel Blob privé ou Cloudflare R2)

**Option A — Vercel Blob (recommandée, 100 % native Vercel)** :
1. Créer un store **Blob privé** (`access: private`, région `cdg1` Paris) dans le projet Vercel ; `BLOB_READ_WRITE_TOKEN` est injecté automatiquement.
2. Régler `STORAGE_DRIVER=vercel-blob` et `STORAGE_BLOB_ACCESS=private`. Les médias restent servis via `/api/media/*` (contrôle RBAC & brouillons).

**Option B — Cloudflare R2 / S3** :
1. Créer un bucket `quantis-atrium-media`.
2. Créer un jeton API R2 « lecture et écriture d'objets » limité à ce bucket.
3. Optionnel : domaine public ou CDN sur le bucket → `STORAGE_CDN_URL`.

## 3. Projet Vercel

1. Pousser le dépôt sur GitHub, puis **Add New → Project** sur Vercel et
   l'importer (framework détecté : Next.js ; aucune commande à changer).
   En ligne de commande : `npx vercel link` puis `npx vercel --prod`.
2. Renseigner les variables d'environnement (Production, et Preview si besoin) :

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL` | URL poolée, rôle `quantis_app` |
| `DATABASE_REALTIME_URL` | URL directe, rôle `quantis_app` |
| `DATABASE_ADMIN_URL` | URL directe du propriétaire (exigée en production, utilisée par les scripts seulement) |
| `STORAGE_DRIVER` | `r2` |
| `STORAGE_S3_ENDPOINT` | `https://<account_id>.r2.cloudflarestorage.com` |
| `STORAGE_S3_BUCKET` | `quantis-atrium-media` |
| `STORAGE_S3_ACCESS_KEY_ID` / `STORAGE_S3_SECRET_ACCESS_KEY` | jeton R2 |
| `STORAGE_CDN_URL` | optionnel |
| `NEXT_PUBLIC_APP_URL` | `https://<domaine>` (liens des QR codes et du suivi) |
| `ORDER_TRACKING_SECRET` | `openssl rand -hex 32` |
| `RESERVATION_TRACKING_SECRET` | `openssl rand -hex 32` |
| `PAYMENT_WEBHOOK_SECRET` | `openssl rand -hex 32` |
| `PAYMENT_GATEWAY_DRIVER` / `NOTIFICATION_DRIVER` | `sandbox` tant qu'aucun prestataire réel n'est branché |

Réglés automatiquement sur Vercel (à ne changer qu'en cas de besoin) :
`DATABASE_POOL_MAX=3`, `DATABASE_PREPARED_STATEMENTS=false`,
`REALTIME_DRIVER=postgres`.

3. Déployer, puis brancher le domaine (**Settings → Domains**) et mettre
   `NEXT_PUBLIC_APP_URL` à jour : les QR codes déjà imprimés pointent vers cette URL.

## 4. Vérifications après déploiement

- `/api/health` répond `200` et indique la base disponible.
- `/etablissements` liste les démos, `/visite/atrium-lodge` charge les panoramas
  depuis R2.
- Passer une commande sur `/menu/<slug>` et la voir arriver sur
  `/espace/cuisine` (ouvert dans un autre navigateur) : cela valide le temps
  réel entre instances.

Pour tester le pont temps réel avant de déployer :

```bash
REALTIME_DRIVER=postgres DATABASE_URL="<URL poolée>" \
DATABASE_REALTIME_URL="<URL directe>" npx tsx scripts/check-realtime.ts
```

## Limites connues

- Les flux temps réel (SSE) sont coupés par Vercel après `maxDuration`
  (300 s) ; le navigateur se reconnecte tout seul et le suivi rafraîchit aussi
  toutes les 15 s.
- Chaque instance qui sert un flux garde une connexion directe ouverte pour
  LISTEN : surveiller le nombre de connexions sur Neon en cas de fort trafic.
- Les traitements Sharp de gros panoramas tournent dans la fonction d'envoi :
  si un envoi dépasse la limite de temps, augmenter `maxDuration` sur la route
  concernée.
