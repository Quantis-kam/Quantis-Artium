/**
 * Cartes, photos, zones de livraison, tables et comptes de démonstration
 * des établissements fictifs « Atrium Lodge » (Bobo-Dioulasso) et
 * « Atrium Grill » (Ouagadougou). Appelé par `npm run db:seed:showcase`.
 */
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { hashPassword } from '@/lib/auth/password';
import { processMenuItemImage } from '@/lib/media/menu-image-processor';
import { getStorageAdapter, type StorageAdapter } from '@/lib/storage';
import type { getAdminDb } from '../index';
import {
  bookableResources,
  deliveryZones,
  establishmentMembers,
  establishments,
  menuCategories,
  menuItems,
  users,
} from '../schema';
import {
  commonsDownloadUrl,
  GRILL_COVER_PHOTO,
  GRILL_MENU,
  LODGE_MENU,
  type ShowcaseCategory,
} from './burkina-menus';

type AdminDb = ReturnType<typeof getAdminDb>['db'];

const id = (n: number) => `5a0c0000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const BURKINA_IDS = {
  lodge: id(1),
  grill: id(2),
  lodgeOwner: id(901),
  lodgeKitchen: id(902),
  grillOwner: id(903),
} as const;

const USER_AGENT = 'QuantisAtriumShowcaseSeeder/1.0 (donnees de demonstration)';

async function download(url: string): Promise<Buffer> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (response.ok) {
      return Buffer.from(await response.arrayBuffer());
    }
    if (response.status === 429 || response.status >= 500) {
      await new Promise((r) => setTimeout(r, 2000 * attempt));
      continue;
    }
    throw new Error(`Téléchargement impossible (${response.status}) : ${url}`);
  }
  throw new Error(`Téléchargement impossible après 3 essais : ${url}`);
}

/** Télécharge et traite chaque photo de plat une seule fois (idempotent). */
async function ensureDishPhotos(
  establishmentId: string,
  menu: ShowcaseCategory[],
  storage: StorageAdapter
): Promise<Map<string, string>> {
  const keys = new Map<string, string>();
  for (const category of menu) {
    for (const dish of category.dishes) {
      if (!dish.photo) {
        continue;
      }
      const key = `${establishmentId}/menu/${dish.id}/showcase.webp`;
      if (!(await storage.exists(key))) {
        console.log(`Photo « ${dish.name} »…`);
        const original = await download(commonsDownloadUrl(dish.photo.commonsFile));
        await storage.putObject({
          key,
          body: await processMenuItemImage(original),
          contentType: 'image/webp',
          cacheControl: 'public, max-age=31536000, immutable',
        });
        await new Promise((r) => setTimeout(r, 400));
      }
      keys.set(dish.id, key);
    }
  }
  return keys;
}

/** Couverture d'Atrium Lodge : vue de la piscine tirée du panorama 360°. */
async function ensureLodgeCover(storage: StorageAdapter): Promise<string> {
  const key = `${BURKINA_IDS.lodge}/cover/piscine.webp`;
  if (await storage.exists(key)) {
    return key;
  }
  const panorama = await storage.getObject('demo-lodge/piscine/full.webp');
  if (!panorama) {
    throw new Error('Panorama de la piscine introuvable : lancez la démo Atrium Lodge.');
  }
  const meta = await sharp(panorama.body).metadata();
  const w = meta.width ?? 6144;
  const h = meta.height ?? 3072;
  const cover = await sharp(panorama.body)
    .extract({
      left: Math.round(w * 0.39),
      top: Math.round(h * 0.33),
      width: Math.round(w * 0.3),
      height: Math.round(h * 0.33),
    })
    .resize(1600, 900, { fit: 'cover' })
    .webp({ quality: 82 })
    .toBuffer();
  await storage.putObject({ key, body: cover, contentType: 'image/webp' });
  return key;
}

async function ensureGrillCover(storage: StorageAdapter): Promise<string> {
  const key = `${BURKINA_IDS.grill}/cover/table.webp`;
  if (!(await storage.exists(key))) {
    const original = await download(commonsDownloadUrl(GRILL_COVER_PHOTO.commonsFile, 1600));
    const cover = await sharp(original)
      .rotate()
      .resize(1600, 900, { fit: 'cover', position: sharp.strategy.attention })
      .webp({ quality: 82 })
      .toBuffer();
    await storage.putObject({ key, body: cover, contentType: 'image/webp' });
  }
  return key;
}

function menuRows(establishmentId: string, menu: ShowcaseCategory[], photoKeys: Map<string, string>) {
  const categories = menu.map((category, index) => ({
    id: category.id,
    establishmentId,
    name: category.name,
    description: category.description,
    sortOrder: index + 1,
    isActive: true,
  }));
  const items = menu.flatMap((category) =>
    category.dishes.map((dish, index) => ({
      id: dish.id,
      establishmentId,
      categoryId: category.id,
      name: dish.name,
      description: dish.description,
      priceMinor: dish.priceMinor,
      currency: 'XOF' as const,
      imageKey: photoKeys.get(dish.id) ?? null,
      prepTimeMinutes: dish.prepTimeMinutes,
      isAvailable: true,
      isFeatured: dish.isFeatured ?? false,
      sortOrder: index + 1,
    }))
  );
  return { categories, items };
}

export async function seedBurkinaShowcase(
  db: AdminDb,
  lodgeSceneIds: { restaurant: string; terrasse: string; chambre: string; rooftop: string }
): Promise<void> {
  const storage = getStorageAdapter();
  const lodgePhotos = await ensureDishPhotos(BURKINA_IDS.lodge, LODGE_MENU, storage);
  const grillPhotos = await ensureDishPhotos(BURKINA_IDS.grill, GRILL_MENU, storage);
  const lodgeCover = await ensureLodgeCover(storage);
  const grillCover = await ensureGrillCover(storage);
  const passwordHash = await hashPassword(
    process.env.SEED_DEMO_PASSWORD ?? 'QuantisDemo2026!'
  );

  const lodge = menuRows(BURKINA_IDS.lodge, LODGE_MENU, lodgePhotos);
  const grill = menuRows(BURKINA_IDS.grill, GRILL_MENU, grillPhotos);

  await db.transaction(async (tx) => {
    await tx
      .update(establishments)
      .set({ coverImageKey: lodgeCover })
      .where(eq(establishments.id, BURKINA_IDS.lodge));

    await tx
      .insert(establishments)
      .values({
        id: BURKINA_IDS.grill,
        slug: 'atrium-grill-ouaga',
        name: 'Atrium Grill',
        type: 'restaurant',
        plan: 'pro',
        status: 'active',
        description:
          'Restaurant de démonstration Quantis Atrium à Ouaga 2000 : poulets braisés, pintade au dolo en canari et jus maison. Commandez depuis la table, à emporter ou en livraison.',
        city: 'Ouagadougou',
        country: 'BF',
        address: 'Ouaga 2000, avenue de la démonstration',
        phone: '+226 65 18 92 61',
        email: 'contactquantisbf@gmail.com',
        websiteUrl: 'https://quantisbf.com',
        coverImageKey: grillCover,
        brandingJson: {
          primaryColor: '#14181F',
          accentColor: '#D9B26F',
          tagline: 'La braise, le canari et le goût du Faso',
        },
        defaultLocale: 'fr',
      })
      .onConflictDoNothing();

    for (const rows of [lodge, grill]) {
      await tx.insert(menuCategories).values(rows.categories).onConflictDoNothing();
      await tx.insert(menuItems).values(rows.items).onConflictDoNothing();
    }
    // Rejouer la démo remet les photos à jour
    for (const [dishId, key] of [...lodgePhotos, ...grillPhotos]) {
      await tx.update(menuItems).set({ imageKey: key }).where(eq(menuItems.id, dishId));
    }

    await tx
      .insert(deliveryZones)
      .values([
        {
          id: id(701),
          establishmentId: BURKINA_IDS.lodge,
          name: 'Bobo centre · Secteurs 1 à 10',
          description: 'Centre-ville, Koko, Dioulassoba et quartiers proches.',
          feeMinor: 500,
          minOrderMinor: 3000,
          estimatedMinutes: 30,
          centerLat: 11.1771,
          centerLng: -4.2979,
          radiusKm: 5,
          sortOrder: 1,
        },
        {
          id: id(702),
          establishmentId: BURKINA_IDS.lodge,
          name: 'Secteur 22 & environs',
          description: 'Autour du lodge, livraison la plus rapide.',
          feeMinor: 300,
          minOrderMinor: 2000,
          estimatedMinutes: 20,
          centerLat: 11.16,
          centerLng: -4.31,
          radiusKm: 3,
          sortOrder: 2,
        },
        {
          id: id(703),
          establishmentId: BURKINA_IDS.grill,
          name: 'Ouaga 2000 & Koulouba',
          description: 'Ouaga 2000, Koulouba, Zone du Bois.',
          feeMinor: 700,
          minOrderMinor: 3000,
          estimatedMinutes: 30,
          centerLat: 12.3166,
          centerLng: -1.5126,
          radiusKm: 6,
          sortOrder: 1,
        },
        {
          id: id(704),
          establishmentId: BURKINA_IDS.grill,
          name: 'Centre-ville · Rood-Woko',
          description: 'Centre, Dapoya, Paspanga et Gounghin.',
          feeMinor: 1000,
          minOrderMinor: 4000,
          estimatedMinutes: 40,
          centerLat: 12.3714,
          centerLng: -1.5197,
          radiusKm: 5,
          sortOrder: 2,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(bookableResources)
      .values([
        { id: id(801), establishmentId: BURKINA_IDS.lodge, kind: 'table', code: 'T-JARDIN-01', name: 'Table jardin, vue piscine', capacity: 4, sceneId: lodgeSceneIds.restaurant },
        { id: id(802), establishmentId: BURKINA_IDS.lodge, kind: 'table', code: 'T-TERR-02', name: 'Table terrasse grillades', capacity: 6, sceneId: lodgeSceneIds.terrasse },
        { id: id(803), establishmentId: BURKINA_IDS.lodge, kind: 'table', code: 'T-ROOF-01', name: 'Table rooftop coucher de soleil', capacity: 2, sceneId: lodgeSceneIds.rooftop },
        { id: id(804), establishmentId: BURKINA_IDS.lodge, kind: 'room', code: 'CH-PRESTIGE', name: 'Chambre Prestige', capacity: 2, basePriceMinor: 45000, sceneId: lodgeSceneIds.chambre },
        { id: id(811), establishmentId: BURKINA_IDS.grill, kind: 'table', code: 'T-01', name: 'Table 1 · paillote', capacity: 4 },
        { id: id(812), establishmentId: BURKINA_IDS.grill, kind: 'table', code: 'T-02', name: 'Table 2 · jardin', capacity: 6 },
        { id: id(813), establishmentId: BURKINA_IDS.grill, kind: 'table', code: 'T-03', name: 'Table 3 · terrasse', capacity: 2 },
      ])
      .onConflictDoNothing();

    await tx
      .insert(users)
      .values([
        { id: BURKINA_IDS.lodgeOwner, email: 'direction@atrium-lodge.example', phone: '+226 65 18 92 61', fullName: 'Direction Atrium Lodge', passwordHash, isPlatformAdmin: false },
        { id: BURKINA_IDS.lodgeKitchen, email: 'cuisine@atrium-lodge.example', phone: '+226 65 18 92 62', fullName: 'Cuisine Atrium Lodge', passwordHash, isPlatformAdmin: false },
        { id: BURKINA_IDS.grillOwner, email: 'direction@atrium-grill.example', phone: '+226 65 18 92 63', fullName: 'Direction Atrium Grill', passwordHash, isPlatformAdmin: false },
      ])
      .onConflictDoNothing();

    await tx
      .insert(establishmentMembers)
      .values([
        { establishmentId: BURKINA_IDS.lodge, userId: BURKINA_IDS.lodgeOwner, role: 'owner', isActive: true },
        { establishmentId: BURKINA_IDS.lodge, userId: BURKINA_IDS.lodgeKitchen, role: 'staff', isActive: true, invitedByUserId: BURKINA_IDS.lodgeOwner },
        { establishmentId: BURKINA_IDS.grill, userId: BURKINA_IDS.grillOwner, role: 'owner', isActive: true },
      ])
      .onConflictDoNothing();
  });
}
