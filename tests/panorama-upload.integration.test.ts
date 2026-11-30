import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { tours } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  generateSyntheticEquirectangularImage,
  processAndStorePanorama,
} from '@/lib/media/panorama-processor';
import {
  assertSafeStorageKey,
  getStorageAdapter,
  LocalStorageAdapter,
} from '@/lib/storage';

let currentCookieToken: string | undefined;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && currentCookieToken
        ? { name, value: currentCookieToken }
        : undefined,
  }),
}));

import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { DELETE as sceneDelete } from '@/app/api/establishments/[establishmentId]/tours/[tourId]/scenes/[sceneId]/route';
import { POST as scenesPost } from '@/app/api/establishments/[establishmentId]/tours/[tourId]/scenes/route';
import {
  GET as toursGet,
  POST as toursPost,
} from '@/app/api/establishments/[establishmentId]/tours/route';
import { GET as mediaGet } from '@/app/api/media/[...key]/route';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'QuantisDemo2026!';

async function loginAs(email: string): Promise<void> {
  const res = await loginPost(
    new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: DEMO_PASSWORD }),
    })
  );
  expect(res.status).toBe(200);
  currentCookieToken = res.cookies.get(SESSION_COOKIE_NAME)?.value;
}

async function logoutCurrent(): Promise<void> {
  if (currentCookieToken) {
    await logoutPost();
    currentCookieToken = undefined;
  }
}

describe('Stockage abstrait, traitement Sharp et upload de panoramas 360° (Étape 3)', () => {
  const createdTourIds: string[] = [];
  let validPanoramaPng: Buffer;

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
    validPanoramaPng = await generateSyntheticEquirectangularImage({
      width: 2048,
      height: 1024,
      skyColor: '#25394a',
      accentColor: '#d9b26f',
      floorColor: '#4e3b31',
    });
  });

  afterAll(async () => {
    await logoutCurrent();
    const { db: adminDb } = getAdminDb();
    if (createdTourIds.length > 0) {
      await adminDb.delete(tours).where(inArray(tours.id, createdTourIds));
    }
    await closeDbConnections();
  });

  it('rejette les clés de stockage dangereuses et gère le stockage local', async () => {
    expect(() => assertSafeStorageKey('../secret.webp')).toThrow();
    expect(() => assertSafeStorageKey('/etc/passwd')).toThrow();
    expect(() => assertSafeStorageKey('a//b.webp')).toThrow();

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'quantis-storage-'));
    try {
      const adapter = new LocalStorageAdapter(tempDir);
      await adapter.putObject({
        key: 'est-1/tour-1/scene-1/thumb.webp',
        body: Buffer.from('demo-bytes'),
        contentType: 'image/webp',
      });

      expect(await adapter.exists('est-1/tour-1/scene-1/thumb.webp')).toBe(
        true
      );
      const readBack = await adapter.getObject(
        'est-1/tour-1/scene-1/thumb.webp'
      );
      expect(readBack?.body.toString()).toBe('demo-bytes');

      await adapter.deletePrefix('est-1/tour-1');
      expect(await adapter.exists('est-1/tour-1/scene-1/thumb.webp')).toBe(
        false
      );
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('adapte automatiquement différents ratios photo en 2:1 et génère les 4 variantes WebP avec Sharp', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'quantis-sharp-'));
    try {
      const adapter = new LocalStorageAdapter(tempDir);
      const keys = {
        fallbackKey: 'test/scene/fallback.webp',
        thumbnailKey: 'test/scene/thumb.webp',
        previewKey: 'test/scene/preview-2k.webp',
        fullKey: 'test/scene/full.webp',
      };

      // Rejette un fichier qui n'est pas une image
      await expect(
        processAndStorePanorama(Buffer.from('not-an-image'), keys, adapter)
      ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });

      // Rejette une icône minuscule (< 160 px)
      const iconPng = await sharp({
        create: {
          width: 64,
          height: 64,
          channels: 3,
          background: { r: 40, g: 50, b: 60 },
        },
      })
        .png()
        .toBuffer();

      await expect(
        processAndStorePanorama(iconPng, keys, adapter)
      ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });

      // Adapte automatiquement une photo 16:9 / ratio 1.79 sans erreur
      const photo179 = await sharp({
        create: {
          width: 1600,
          height: 894,
          channels: 3,
          background: { r: 70, g: 95, b: 120 },
        },
      })
        .jpeg()
        .toBuffer();

      const res179 = await processAndStorePanorama(photo179, keys, adapter);
      expect(res179.widthPx).toBe(1600);
      expect(res179.heightPx).toBe(800);
      expect(res179.adaptedAspectRatio).toBe(true);

      // Adapte automatiquement une photo carrée 1:1 (composition fond flouté 2:1)
      const squarePng = await sharp({
        create: {
          width: 1024,
          height: 1024,
          channels: 3,
          background: { r: 40, g: 50, b: 60 },
        },
      })
        .png()
        .toBuffer();

      const resSquare = await processAndStorePanorama(squarePng, keys, adapter);
      expect(resSquare.widthPx).toBe(1024);
      expect(resSquare.heightPx).toBe(512);
      expect(resSquare.adaptedAspectRatio).toBe(true);

      // Met à l'échelle proprement une petite photo 800x400 vers 1024x512
      const smallEquirect = await sharp({
        create: {
          width: 800,
          height: 400,
          channels: 3,
          background: { r: 40, g: 50, b: 60 },
        },
      })
        .png()
        .toBuffer();

      const resSmall = await processAndStorePanorama(
        smallEquirect,
        keys,
        adapter
      );
      expect(resSmall.widthPx).toBe(1024);
      expect(resSmall.heightPx).toBe(512);

      // Traite un panorama 2:1 natif
      const result = await processAndStorePanorama(
        validPanoramaPng,
        keys,
        adapter
      );

      expect(result.widthPx).toBe(2048);
      expect(result.heightPx).toBe(1024);
      expect(result.adaptedAspectRatio).toBe(false);
      expect(result.fallbackSizeBytes).toBeGreaterThan(0);
      expect(result.thumbnailSizeBytes).toBeGreaterThan(0);
      expect(result.previewSizeBytes).toBeGreaterThan(0);
      expect(result.fullSizeBytes).toBeGreaterThan(0);

      const thumbMeta = await sharp(
        (await adapter.getObject(keys.thumbnailKey))!.body
      ).metadata();
      expect(thumbMeta.format).toBe('webp');
      expect(thumbMeta.width).toBe(400);
      expect(thumbMeta.height).toBe(200);

      const fallbackMeta = await sharp(
        (await adapter.getObject(keys.fallbackKey))!.body
      ).metadata();
      expect(fallbackMeta.format).toBe('webp');
      expect(fallbackMeta.width).toBe(512);
      expect(fallbackMeta.height).toBe(256);
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('gère le flux complet création visite -> upload panorama -> isolation média brouillon -> suppression', async () => {
    currentCookieToken = undefined;

    // 1. Un client ne peut pas lire ni créer les visites brouillons
    await loginAs('claire.client@quantis-demo.example');
    const clientToursRes = await toursGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/tours`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(clientToursRes.status).toBe(403);
    await logoutCurrent();

    // 2. Le propriétaire crée une nouvelle visite brouillon
    await loginAs('aminata.kone@palmierdor.example');
    const createTourRes = await toursPost(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/tours`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Terrasse Rooftop Test Étape 3',
            description: 'Visite test en brouillon.',
          }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(createTourRes.status).toBe(201);
    const tourPayload = (await createTourRes.json()) as {
      tour: { id: string; isPublished: boolean };
    };
    const tourId = tourPayload.tour.id;
    createdTourIds.push(tourId);
    expect(tourPayload.tour.isPublished).toBe(false);

    // 3. Upload d'un panorama 360° via multipart/form-data
    const formData = new FormData();
    formData.append('title', 'Vue Panoramique Rooftop');
    formData.append('roomCategory', 'terrace');
    formData.append(
      'file',
      new File([new Uint8Array(validPanoramaPng)], 'rooftop.png', {
        type: 'image/png',
      })
    );

    const uploadRes = await scenesPost(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/tours/${tourId}/scenes`,
        {
          method: 'POST',
          body: formData,
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          tourId,
        }),
      }
    );
    expect(uploadRes.status).toBe(201);
    const uploadBody = (await uploadRes.json()) as {
      scene: {
        id: string;
        widthPx: number;
        heightPx: number;
        processingStatus: string;
        thumbnailUrl: string;
        fallbackUrl: string;
        previewUrl: string;
        fullUrl: string;
      };
    };
    const scene = uploadBody.scene;
    expect(scene.widthPx).toBe(2048);
    expect(scene.heightPx).toBe(1024);
    expect(scene.processingStatus).toBe('ready');

    const thumbKeySegments = scene.thumbnailUrl
      .replace('/api/media/', '')
      .split('/');

    // Le propriétaire accède au média brouillon (200 private)
    const ownerMediaRes = await mediaGet(
      new NextRequest(`http://localhost:3000${scene.thumbnailUrl}`),
      { params: Promise.resolve({ key: thumbKeySegments }) }
    );
    expect(ownerMediaRes.status).toBe(200);
    expect(ownerMediaRes.headers.get('content-type')).toBe('image/webp');
    expect(ownerMediaRes.headers.get('cache-control')).toContain('private');
    await logoutCurrent();

    // 4. Anonyme bloqué sur un média brouillon (401)
    const anonDraftMedia = await mediaGet(
      new NextRequest(`http://localhost:3000${scene.thumbnailUrl}`),
      { params: Promise.resolve({ key: thumbKeySegments }) }
    );
    expect(anonDraftMedia.status).toBe(401);

    // 5. Client du même établissement bloqué sur média brouillon (403)
    await loginAs('claire.client@quantis-demo.example');
    const clientDraftMedia = await mediaGet(
      new NextRequest(`http://localhost:3000${scene.thumbnailUrl}`),
      { params: Promise.resolve({ key: thumbKeySegments }) }
    );
    expect(clientDraftMedia.status).toBe(403);
    await logoutCurrent();

    // 6. Propriétaire d'un autre établissement bloqué sur média brouillon (403)
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossTenantMedia = await mediaGet(
      new NextRequest(`http://localhost:3000${scene.thumbnailUrl}`),
      { params: Promise.resolve({ key: thumbKeySegments }) }
    );
    expect(crossTenantMedia.status).toBe(403);
    await logoutCurrent();

    // 7. Anonyme autorisé sur un média d'une visite publiée (200 public)
    const publicPublishedMedia = await mediaGet(
      new NextRequest('http://localhost:3000/api/media/palmier/lobby/thumb.webp'),
      {
        params: Promise.resolve({
          key: ['palmier', 'lobby', 'thumb.webp'],
        }),
      }
    );
    expect(publicPublishedMedia.status).toBe(200);
    expect(publicPublishedMedia.headers.get('cache-control')).toContain(
      'public'
    );

    // 8. Suppression de scène et nettoyage disque
    await loginAs('aminata.kone@palmierdor.example');
    const delRes = await sceneDelete(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/tours/${tourId}/scenes/${scene.id}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          tourId,
          sceneId: scene.id,
        }),
      }
    );
    expect(delRes.status).toBe(200);

    const storage = getStorageAdapter();
    expect(await storage.exists(thumbKeySegments.join('/'))).toBe(false);

    // Vérifie que initialSceneId a bien été remis à null
    const { db: adminDb } = getAdminDb();
    const [updatedTour] = await adminDb
      .select({ initialSceneId: tours.initialSceneId })
      .from(tours)
      .where(eq(tours.id, tourId));
    expect(updatedTour?.initialSceneId).toBeNull();
  });
});

