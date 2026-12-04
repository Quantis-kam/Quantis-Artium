/**
 * Démo commerciale « Atrium Lodge » : un établissement fictif de Bobo-Dioulasso
 * monté avec de vraies photos 360° (Poly Haven, licence CC0 — domaine public).
 *
 * Indépendant du seed de test : `npm run db:seed:showcase`.
 * Les panoramas sont téléchargés une seule fois puis traités par le même
 * pipeline Sharp que les envois des établissements.
 */
import path from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { processAndStorePanorama } from '@/lib/media/panorama-processor';
import { getStorageAdapter } from '@/lib/storage';
import { closeDbConnections, getAdminDb } from './index';
import { establishments, hotspots, scenes, tours } from './schema';
import { seedBurkinaShowcase } from './showcase/seed-burkina';
import type { RoomCategory } from './schema/enums';

const POLY_HAVEN_JPG =
  'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/';

export const SHOWCASE_IDS = {
  establishment: '5a0c0000-0000-4000-8000-000000000001',
  tour: '5a0c0000-0000-4000-8000-000000000101',
} as const;

const PI = Math.PI;
/** Convertit une position relative dans l'image (0 à 1) en angles Photo Sphere Viewer. */
function at(fx: number, fy: number): { yaw: number; pitch: number } {
  return { yaw: (fx - 0.5) * 2 * PI, pitch: (0.5 - fy) * PI };
}

interface ShowcaseScene {
  id: string;
  key: string;
  source: string;
  title: string;
  roomCategory: RoomCategory;
  initialYaw: number;
}

const SCENES: ShowcaseScene[] = [
  { id: '5a0c0000-0000-4000-8000-000000000201', key: 'piscine', source: 'pool', title: 'Piscine & jardin tropical', roomCategory: 'pool', initialYaw: 0.25 },
  { id: '5a0c0000-0000-4000-8000-000000000202', key: 'terrasse', source: 'qwantani_patio', title: 'Terrasse & coin grillades', roomCategory: 'terrace', initialYaw: 0.38 },
  { id: '5a0c0000-0000-4000-8000-000000000203', key: 'restaurant', source: 'bush_restaurant', title: 'Restaurant panoramique', roomCategory: 'dining_room', initialYaw: -0.4 },
  { id: '5a0c0000-0000-4000-8000-000000000204', key: 'cafe', source: 'comfy_cafe', title: 'Café-salon', roomCategory: 'bar', initialYaw: -0.3 },
  { id: '5a0c0000-0000-4000-8000-000000000205', key: 'chambre', source: 'hotel_room', title: 'Chambre Prestige', roomCategory: 'room', initialYaw: 1.47 },
  { id: '5a0c0000-0000-4000-8000-000000000206', key: 'rooftop', source: 'hotel_rooftop_balcony', title: 'Rooftop panoramique', roomCategory: 'terrace', initialYaw: 2.07 },
];

const sceneId = (key: string): string => {
  const found = SCENES.find((s) => s.key === key);
  if (!found) {
    throw new Error(`Scène inconnue : ${key}`);
  }
  return found.id;
};

interface ShowcaseHotspot {
  from: string;
  to?: string;
  kind: 'navigation' | 'info';
  label: string;
  description?: string;
  pos: { yaw: number; pitch: number };
}

const HOTSPOTS: ShowcaseHotspot[] = [
  { from: 'piscine', to: 'terrasse', kind: 'navigation', label: 'Terrasse & grillades', pos: at(0.27, 0.47) },
  { from: 'piscine', to: 'restaurant', kind: 'navigation', label: 'Restaurant', pos: at(0.71, 0.47) },
  { from: 'piscine', kind: 'info', label: 'Piscine à débordement', description: 'Ouverte de 7 h à 20 h, transats et serviettes fournis. Accès libre pour les clients de l’hôtel.', pos: at(0.5, 0.7) },

  { from: 'terrasse', to: 'piscine', kind: 'navigation', label: 'Piscine', pos: at(0.408, 0.594) },
  { from: 'terrasse', to: 'restaurant', kind: 'navigation', label: 'Restaurant', pos: at(0.861, 0.62) },
  { from: 'terrasse', kind: 'info', label: 'Soirée grillades', description: 'Chaque vendredi soir : poulet bicyclette, brochettes et poisson braisé au feu de bois.', pos: at(0.561, 0.55) },

  { from: 'restaurant', to: 'terrasse', kind: 'navigation', label: 'Terrasse', pos: at(0.475, 0.46) },
  { from: 'restaurant', to: 'cafe', kind: 'navigation', label: 'Café-salon', pos: at(0.727, 0.44) },
  { from: 'restaurant', to: 'piscine', kind: 'navigation', label: 'Piscine', pos: at(0.05, 0.45) },
  { from: 'restaurant', kind: 'info', label: 'Table avec vue', description: '60 couverts face au jardin. Réservez votre table directement depuis la visite.', pos: at(0.408, 0.73) },

  { from: 'cafe', to: 'restaurant', kind: 'navigation', label: 'Restaurant', pos: at(0.357, 0.55) },
  { from: 'cafe', to: 'chambre', kind: 'navigation', label: 'Monter aux chambres', pos: at(0.504, 0.535) },

  { from: 'chambre', to: 'cafe', kind: 'navigation', label: 'Café-salon', pos: at(0.128, 0.505) },
  { from: 'chambre', to: 'rooftop', kind: 'navigation', label: 'Rooftop', pos: at(0.6, 0.44) },
  { from: 'chambre', kind: 'info', label: 'Lit king size', description: 'Literie premium, climatisation silencieuse, Wi-Fi fibre et bureau de travail.', pos: at(0.797, 0.7) },

  { from: 'rooftop', to: 'chambre', kind: 'navigation', label: 'Chambre Prestige', pos: at(0.268, 0.525) },
  { from: 'rooftop', to: 'piscine', kind: 'navigation', label: 'Descendre à la piscine', pos: at(0.574, 0.54) },
  { from: 'rooftop', kind: 'info', label: 'Vue sur toute la ville', description: 'Idéal pour un apéritif au coucher du soleil ou un événement privé jusqu’à 40 personnes.', pos: at(0.829, 0.5) },
];

function storageKeys(key: string) {
  return {
    fallbackKey: `demo-lodge/${key}/fallback.webp`,
    thumbnailKey: `demo-lodge/${key}/thumb.webp`,
    previewKey: `demo-lodge/${key}/preview-2k.webp`,
    fullKey: `demo-lodge/${key}/full.webp`,
  };
}

async function ensureShowcasePanoramas(): Promise<Map<string, { width: number; height: number; bytes: number }>> {
  const storage = getStorageAdapter();
  const info = new Map<string, { width: number; height: number; bytes: number }>();

  for (const scene of SCENES) {
    const keys = storageKeys(scene.key);
    if (await storage.exists(keys.thumbnailKey)) {
      info.set(scene.key, { width: 6144, height: 3072, bytes: 0 });
      continue;
    }
    console.log(`Téléchargement du panorama « ${scene.title} »…`);
    const response = await fetch(`${POLY_HAVEN_JPG}${scene.source}.jpg`);
    if (!response.ok) {
      throw new Error(`Téléchargement impossible (${response.status}) : ${scene.source}`);
    }
    const original = Buffer.from(await response.arrayBuffer());
    // Ramène les très gros fichiers sous la limite d'envoi (40 Mo) sans perte visible
    const master = await sharp(original, { limitInputPixels: false })
      .resize(6144, 3072, { fit: 'fill' })
      .jpeg({ quality: 90, mozjpeg: true })
      .toBuffer();
    await processAndStorePanorama(master, keys, storage);
    info.set(scene.key, { width: 6144, height: 3072, bytes: master.byteLength });
  }
  return info;
}

export async function runShowcaseSeed(): Promise<void> {
  const { db } = getAdminDb();
  const sizes = await ensureShowcasePanoramas();

  await db.transaction(async (tx) => {
    await tx
      .insert(establishments)
      .values({
        id: SHOWCASE_IDS.establishment,
        slug: 'atrium-lodge-demo',
        name: 'Atrium Lodge',
        type: 'hotel_restaurant',
        plan: 'premium_3d',
        status: 'active',
        description:
          'Établissement de démonstration Quantis Atrium : piscine, terrasse grillades, restaurant, café-salon, chambres et rooftop. Visitez chaque espace en 360° avant de réserver.',
        city: 'Bobo-Dioulasso',
        country: 'BF',
        address: 'Secteur 22',
        phone: '+226 65 18 92 61',
        email: 'contactquantisbf@gmail.com',
        websiteUrl: 'https://quantisbf.com',
        brandingJson: {
          primaryColor: '#0B1A2E',
          accentColor: '#D4AF37',
          tagline: 'Vivez le lodge avant même d’arriver',
        },
        defaultLocale: 'fr',
      })
      .onConflictDoNothing();

    await tx
      .insert(tours)
      .values({
        id: SHOWCASE_IDS.tour,
        establishmentId: SHOWCASE_IDS.establishment,
        slug: 'visite-complete',
        title: 'Visite complète du lodge',
        description: 'Piscine, terrasse, restaurant, café-salon, chambre et rooftop en 360°.',
        level: 'panorama_360',
        isPublished: true,
        publishedAt: new Date('2026-12-04T09:00:00Z'),
        qrCodeSlug: 'atrium-lodge',
        initialSceneId: null,
      })
      .onConflictDoNothing();

    await tx
      .insert(scenes)
      .values(
        SCENES.map((s, index) => {
          const keys = storageKeys(s.key);
          const size = sizes.get(s.key);
          return {
            id: s.id,
            establishmentId: SHOWCASE_IDS.establishment,
            tourId: SHOWCASE_IDS.tour,
            title: s.title,
            roomCategory: s.roomCategory,
            sortOrder: index + 1,
            initialYaw: s.initialYaw,
            initialPitch: 0,
            initialFov: 75,
            fallbackImageKey: keys.fallbackKey,
            thumbnailKey: keys.thumbnailKey,
            previewImageKey: keys.previewKey,
            fullImageKey: keys.fullKey,
            widthPx: size?.width ?? 6144,
            heightPx: size?.height ?? 3072,
            fileSizeBytes: size?.bytes || null,
            processingStatus: 'ready' as const,
          };
        })
      )
      .onConflictDoNothing();

    await tx
      .update(tours)
      .set({ initialSceneId: sceneId('piscine') })
      .where(eq(tours.id, SHOWCASE_IDS.tour));

    await tx
      .insert(hotspots)
      .values(
        HOTSPOTS.map((h, index) => ({
          id: `5a0c0000-0000-4000-8000-${String(301 + index).padStart(12, '0')}`,
          establishmentId: SHOWCASE_IDS.establishment,
          sceneId: sceneId(h.from),
          targetSceneId: h.to ? sceneId(h.to) : null,
          kind: h.kind,
          label: h.label,
          description: h.description ?? null,
          yaw: h.pos.yaw,
          pitch: h.pos.pitch,
          sortOrder: index + 1,
        }))
      )
      .onConflictDoNothing();
  });

  // Cartes illustrées, couvertures et second établissement (Ouagadougou)
  await seedBurkinaShowcase(db, {
    restaurant: sceneId('restaurant'),
    terrasse: sceneId('terrasse'),
    chambre: sceneId('chambre'),
    rooftop: sceneId('rooftop'),
  });
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  runShowcaseSeed()
    .then(async () => {
      await closeDbConnections();
      console.log(
        'Démos prêtes : /visite/atrium-lodge, /menu/atrium-lodge-demo, /menu/atrium-grill-ouaga'
      );
    })
    .catch(async (error: unknown) => {
      await closeDbConnections();
      console.error('Échec de la démo :', error);
      process.exitCode = 1;
    });
}
