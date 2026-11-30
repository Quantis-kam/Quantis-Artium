import { and, eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb, getDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { immersiveSpaces, spatialPins } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  generateDemoBinaryGlbBuffer,
  generateDemoBinaryPlyScanBuffer,
  generateDemoSplatBuffer,
  validateSpatialAssetBuffer,
} from '@/lib/spatial/asset-validator';
import {
  createImmersiveSpaceSchema,
  createSpatialPinSchema,
} from '@/lib/spatial/schemas';
import { getStorageAdapter } from '@/lib/storage';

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
import {
  GET as getSpaceAssetRoute,
  POST as uploadSpaceAssetRoute,
} from '@/app/api/establishments/[establishmentId]/spaces-3d/[spaceId]/asset/route';
import {
  DELETE as deletePinRoute,
  PATCH as patchPinRoute,
} from '@/app/api/establishments/[establishmentId]/spaces-3d/[spaceId]/pins/[pinId]/route';
import { POST as createPinRoute } from '@/app/api/establishments/[establishmentId]/spaces-3d/[spaceId]/pins/route';
import {
  DELETE as deleteSpaceRoute,
  GET as getSpaceDetailRoute,
  PATCH as patchSpaceRoute,
} from '@/app/api/establishments/[establishmentId]/spaces-3d/[spaceId]/route';
import {
  GET as listSpacesRoute,
  POST as createSpaceRoute,
} from '@/app/api/establishments/[establishmentId]/spaces-3d/route';
import { GET as publicSpaceAssetRoute } from '@/app/api/public/establishments/[slug]/spaces-3d/[spaceSlug]/asset/route';
import { GET as publicListSpacesRoute } from '@/app/api/public/establishments/[slug]/spaces-3d/route';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'QuantisDemo2026!';

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const record = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof record.code === 'string') {
    return record.code;
  }
  if (record.cause && typeof record.cause.code === 'string') {
    return record.cause.code;
  }
  return undefined;
}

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

describe('Phase 5 Module 5.1 — Espaces 3D immersifs, validation binaire, RLS & API', () => {
  const createdSpaceIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await logoutCurrent();
    if (createdSpaceIds.length > 0) {
      const { db } = getAdminDb();
      const storage = getStorageAdapter();
      for (const spaceId of createdSpaceIds) {
        await db.delete(immersiveSpaces).where(eq(immersiveSpaces.id, spaceId));
        await storage.deletePrefix(
          `${SEED_IDS.establishments.palmier}/spaces-3d/${spaceId}/`
        );
      }
    }
    await closeDbConnections();
  });

  it('valide les binaires .glb, .gltf embarqué, .ply, .splat et rejette les payloads dangereux ou invalides', () => {
    const glb = generateDemoBinaryGlbBuffer();
    const glbInfo = validateSpatialAssetBuffer('pavilion.glb', glb);
    expect(glbInfo.format).toBe('glb');
    expect(glbInfo.contentType).toBe('model/gltf-binary');

    const ply = generateDemoBinaryPlyScanBuffer(120);
    const plyInfo = validateSpatialAssetBuffer('terrace.ply', ply);
    expect(plyInfo.format).toBe('ply');
    expect(plyInfo.contentType).toBe('application/x-ply');

    const splat = generateDemoSplatBuffer(16);
    const splatInfo = validateSpatialAssetBuffer('scene.splat', splat);
    expect(splatInfo.format).toBe('splat');

    const embeddedGltf = Buffer.from(
      JSON.stringify({
        asset: { version: '2.0' },
        buffers: [{ uri: 'data:application/octet-stream;base64,AAAA' }],
      }),
      'utf8'
    );
    expect(validateSpatialAssetBuffer('embedded.gltf', embeddedGltf).format).toBe(
      'gltf'
    );

    const ssrfGltf = Buffer.from(
      JSON.stringify({
        asset: { version: '2.0' },
        buffers: [{ uri: 'https://evil.example/internal.bin' }],
      }),
      'utf8'
    );
    expect(() => validateSpatialAssetBuffer('ssrf.gltf', ssrfGltf)).toThrow();

    const traversalGltf = Buffer.from(
      JSON.stringify({
        asset: { version: '2.0' },
        images: [{ uri: '../../etc/passwd' }],
      }),
      'utf8'
    );
    expect(() =>
      validateSpatialAssetBuffer('traversal.gltf', traversalGltf)
    ).toThrow();

    expect(() =>
      validateSpatialAssetBuffer('broken.glb', Buffer.from('NOT_A_GLB'))
    ).toThrow();
    expect(() =>
      validateSpatialAssetBuffer('broken.splat', Buffer.alloc(31))
    ).toThrow();
    expect(() =>
      validateSpatialAssetBuffer('script.html', Buffer.from('<script>alert(1)</script>'))
    ).toThrow();

    const parsedSpace = createImmersiveSpaceSchema.parse({
      title: 'Salon Lagunaire 3D',
      level: 'model_3d',
    });
    expect(parsedSpace.level).toBe('model_3d');

    const parsedPin = createSpatialPinSchema.parse({
      label: 'Table VIP',
      posX: 1.5,
      posY: 0.9,
      posZ: -2.4,
    });
    expect(parsedPin.kind).toBe('resource');
  });

  it('applique RLS (fail-closed) et clés étrangères composites sur immersive_spaces et spatial_pins', async () => {
    const db = getDb();
    const [unscopedSpaces, unscopedPins] = await Promise.all([
      db.select().from(immersiveSpaces),
      db.select().from(spatialPins),
    ]);
    expect(unscopedSpaces).toHaveLength(0);
    expect(unscopedPins).toHaveLength(0);

    const palmierSpaces = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => tx.select().from(immersiveSpaces)
    );
    expect(
      palmierSpaces.some(
        (s) => s.id === SEED_IDS.immersiveSpaces.palmierFloorplan3d
      )
    ).toBe(true);
    expect(
      palmierSpaces.some(
        (s) => s.id === SEED_IDS.immersiveSpaces.escaleTerraceScan
      )
    ).toBe(false);

    // Tentative d'écriture cross-tenant bloquée par RLS (42501)
    let rlsCode: string | undefined;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(immersiveSpaces).values({
            establishmentId: SEED_IDS.establishments.escale,
            slug: 'cross-tenant-hack',
            title: 'Intrusion 3D',
            level: 'model_3d',
          });
        }
      );
    } catch (error) {
      rlsCode = getPgErrorCode(error);
    }
    expect(rlsCode).toBe('42501');

    // Tentative de référence resourceId appartenant à un autre établissement bloquée par FK composite (23503)
    let fkCode: string | undefined;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(spatialPins).values({
            establishmentId: SEED_IDS.establishments.palmier,
            spaceId: SEED_IDS.immersiveSpaces.palmierFloorplan3d,
            resourceId: SEED_IDS.resources.escaleTableMer,
            kind: 'resource',
            label: 'Faux lien',
          });
        }
      );
    } catch (error) {
      fkCode = getPgErrorCode(error);
    }
    expect(fkCode).toBe('23503');
  });

  it('expose les espaces 3D publiés et variantes primary/mobile sans exposer de brouillons', async () => {
    const publicListRes = await publicListSpacesRoute(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/spaces-3d'
      ),
      { params: Promise.resolve({ slug: 'hotel-le-palmier-dor' }) }
    );
    expect(publicListRes.status).toBe(200);
    const listBody = (await publicListRes.json()) as {
      spaces: Array<{
        space: { slug: string; mobileAssetUrl: string | null };
        pins: Array<{ id: string }>;
      }>;
    };
    expect(listBody.spaces.length).toBeGreaterThanOrEqual(1);
    const palmierSpace = listBody.spaces.find(
      (s) => s.space.slug === 'plan-3d-atrium-suites'
    );
    expect(palmierSpace).toBeTruthy();
    expect(palmierSpace?.pins).toHaveLength(4);
    expect(palmierSpace?.space.mobileAssetUrl).toContain('variant=mobile');

    // Streaming scan 3D PLY public : primary vs mobile plus léger
    const primaryRes = await publicSpaceAssetRoute(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/restaurant-lescale-lagune/spaces-3d/scan-3d-terrasse-ocean/asset?variant=primary'
      ),
      {
        params: Promise.resolve({
          slug: 'restaurant-lescale-lagune',
          spaceSlug: 'scan-3d-terrasse-ocean',
        }),
      }
    );
    expect(primaryRes.status).toBe(200);
    expect(primaryRes.headers.get('Content-Type')).toBe('application/x-ply');
    expect(primaryRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const primaryBuf = Buffer.from(await primaryRes.arrayBuffer());

    const mobileRes = await publicSpaceAssetRoute(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/restaurant-lescale-lagune/spaces-3d/scan-3d-terrasse-ocean/asset?variant=mobile'
      ),
      {
        params: Promise.resolve({
          slug: 'restaurant-lescale-lagune',
          spaceSlug: 'scan-3d-terrasse-ocean',
        }),
      }
    );
    expect(mobileRes.status).toBe(200);
    const mobileBuf = Buffer.from(await mobileRes.arrayBuffer());
    expect(mobileBuf.length).toBeLessThan(primaryBuf.length);
  });

  it('gère le cycle complet Studio 3D (RBAC, upload .glb/.ply, repères, publication & suppression)', async () => {
    const palmierId = SEED_IDS.establishments.palmier;

    // 1. Non authentifié refusé
    const unauthRes = await listSpacesRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/spaces-3d`),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(unauthRes.status).toBe(401);

    // 2. Autre établissement refusé
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossTenantRes = await listSpacesRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/spaces-3d`),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(crossTenantRes.status).toBe(403);

    // 3. Staff Palmier : crée brouillon, importe .glb primary + mobile, manipule pins, mais ne peut pas publier
    await loginAs('nadia.bamba@palmierdor.example');
    const createRes = await createSpaceRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/spaces-3d`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Pavillon VIP 3D Test',
          description: 'Modèle glTF de démonstration isolé',
          level: 'scan_3d',
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      space: { id: string; slug: string; isPublished: boolean };
    };
    const spaceId = createdBody.space.id;
    const spaceSlug = createdBody.space.slug;
    createdSpaceIds.push(spaceId);
    expect(createdBody.space.isPublished).toBe(false);

    // Brouillon invisible sur les routes publiques
    const draftPublicRes = await publicSpaceAssetRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/spaces-3d/${spaceSlug}/asset`
      ),
      {
        params: Promise.resolve({
          slug: 'hotel-le-palmier-dor',
          spaceSlug,
        }),
      }
    );
    expect(draftPublicRes.status).toBe(404);

    // Upload fichier corrompu -> 400
    const badForm = new FormData();
    badForm.set(
      'file',
      new File([Buffer.from('bad-binary')], 'corrupt.glb', {
        type: 'model/gltf-binary',
      })
    );
    const badUploadRes = await uploadSpaceAssetRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}/asset`,
        { method: 'POST', body: badForm }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(badUploadRes.status).toBe(400);

    // Upload GLB primary valide -> 200 + lecture privée autorisée
    const glbBuffer = generateDemoBinaryGlbBuffer();
    const goodForm = new FormData();
    goodForm.set('variant', 'primary');
    goodForm.set(
      'file',
      new File([new Uint8Array(glbBuffer)], 'pavilion.glb', {
        type: 'model/gltf-binary',
      })
    );
    const uploadPrimaryRes = await uploadSpaceAssetRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}/asset`,
        { method: 'POST', body: goodForm }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(uploadPrimaryRes.status).toBe(200);
    const uploadPrimaryBody = (await uploadPrimaryRes.json()) as {
      space: { fileFormat: string; fileSizeBytes: number; hasPrimaryAsset: boolean };
    };
    expect(uploadPrimaryBody.space.fileFormat).toBe('glb');
    expect(uploadPrimaryBody.space.hasPrimaryAsset).toBe(true);
    expect(uploadPrimaryBody.space.fileSizeBytes).toBe(glbBuffer.length);

    // Lecture privée OK, lecture publique toujours 404 tant que brouillon
    const privateStreamRes = await getSpaceAssetRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}/asset`
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(privateStreamRes.status).toBe(200);
    expect(privateStreamRes.headers.get('Content-Type')).toBe('model/gltf-binary');
    expect(Buffer.from(await privateStreamRes.arrayBuffer()).equals(glbBuffer)).toBe(
      true
    );

    const stillDraftPublicRes = await publicSpaceAssetRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/spaces-3d/${spaceSlug}/asset`
      ),
      {
        params: Promise.resolve({
          slug: 'hotel-le-palmier-dor',
          spaceSlug,
        }),
      }
    );
    expect(stillDraftPublicRes.status).toBe(404);

    // Création, mise à jour et rejet cross-tenant d'un repère 3D
    const badPinRes = await createPinRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}/pins`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'resource',
            label: 'Table illégale',
            resourceId: SEED_IDS.resources.escaleTableMer,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(badPinRes.status).toBe(404);

    const createPinRes = await createPinRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}/pins`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'resource',
            label: 'Table Vue Lagune VIP',
            resourceId: SEED_IDS.resources.palmierTableLagune,
            posX: 2.1,
            posY: 0.9,
            posZ: 1.4,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(createPinRes.status).toBe(201);
    const createdPinBody = (await createPinRes.json()) as {
      pin: { id: string; resource: { id: string } | null };
    };
    const pinId = createdPinBody.pin.id;
    expect(createdPinBody.pin.resource?.id).toBe(
      SEED_IDS.resources.palmierTableLagune
    );

    const patchPinRes = await patchPinRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}/pins/${pinId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ posX: 3.5, label: 'Table Lagune VIP Maj' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: palmierId,
          spaceId,
          pinId,
        }),
      }
    );
    expect(patchPinRes.status).toBe(200);

    // Staff ne peut pas publier -> 403
    const staffPublishRes = await patchSpaceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPublished: true }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(staffPublishRes.status).toBe(403);

    // 4. Manager Palmier publie -> actif public devient immédiatement accessible en 200
    await loginAs('karim.diallo@palmierdor.example');
    const managerPublishRes = await patchSpaceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPublished: true }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(managerPublishRes.status).toBe(200);

    const publishedPublicAssetRes = await publicSpaceAssetRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/spaces-3d/${spaceSlug}/asset`
      ),
      {
        params: Promise.resolve({
          slug: 'hotel-le-palmier-dor',
          spaceSlug,
        }),
      }
    );
    expect(publishedPublicAssetRes.status).toBe(200);
    expect(
      Buffer.from(await publishedPublicAssetRes.arrayBuffer()).equals(glbBuffer)
    ).toBe(true);

    const detailRes = await getSpaceDetailRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}`
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(detailRes.status).toBe(200);

    // Dépublication puis suppression pin + espace
    const unpublishRes = await patchSpaceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPublished: false }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(unpublishRes.status).toBe(200);

    const delPinRes = await deletePinRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}/pins/${pinId}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: palmierId,
          spaceId,
          pinId,
        }),
      }
    );
    expect(delPinRes.status).toBe(200);

    const delSpaceRes = await deleteSpaceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/spaces-3d/${spaceId}`,
        { method: 'DELETE' }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, spaceId }) }
    );
    expect(delSpaceRes.status).toBe(200);

    // Vérifier suppression en base (plus besoin en afterAll)
    const { db } = getAdminDb();
    const remaining = await db
      .select({ id: immersiveSpaces.id })
      .from(immersiveSpaces)
      .where(and(eq(immersiveSpaces.id, spaceId)));
    expect(remaining).toHaveLength(0);
  });
});
