import { inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { captureRequests, establishments, users } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { generateSyntheticEquirectangularImage } from '@/lib/media/panorama-processor';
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
import { POST as registerPost } from '@/app/api/auth/register/route';
import {
  GET as captureGet,
  POST as capturePost,
} from '@/app/api/capture-requests/route';
import { PATCH as tourPatch } from '@/app/api/establishments/[establishmentId]/tours/[tourId]/route';
import { POST as scenesPost } from '@/app/api/establishments/[establishmentId]/tours/[tourId]/scenes/route';
import { POST as toursPost } from '@/app/api/establishments/[establishmentId]/tours/route';
import { GET as publicQrGet } from '@/app/api/public/tours/[qrCodeSlug]/qr/route';
import { GET as publicTourGet } from '@/app/api/public/tours/[qrCodeSlug]/route';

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

describe('Page publique, QR code et demande de capture (Étape 5)', () => {
  const createdCaptureIds: string[] = [];
  const createdEstablishmentIds: string[] = [];
  const createdUserIds: string[] = [];
  let samplePanorama: Buffer;

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
    samplePanorama = await generateSyntheticEquirectangularImage({
      width: 1600,
      height: 800,
      skyColor: '#1f364d',
      accentColor: '#d9b26f',
      floorColor: '#4c3a2f',
    });
  });

  afterAll(async () => {
    await logoutCurrent();
    const { db: adminDb } = getAdminDb();
    if (createdCaptureIds.length > 0) {
      await adminDb
        .delete(captureRequests)
        .where(inArray(captureRequests.id, createdCaptureIds));
    }
    for (const estId of createdEstablishmentIds) {
      await getStorageAdapter().deletePrefix(estId).catch(() => {});
    }
    if (createdEstablishmentIds.length > 0) {
      await adminDb
        .delete(establishments)
        .where(inArray(establishments.id, createdEstablishmentIds));
    }
    if (createdUserIds.length > 0) {
      await adminDb.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDbConnections();
  });

  it('sert les visites publiées publiquement et bloque les brouillons (404)', async () => {
    currentCookieToken = undefined;

    const pubRes = await publicTourGet(
      new NextRequest('http://localhost:3000/api/public/tours/palmier-atrium'),
      { params: Promise.resolve({ qrCodeSlug: 'palmier-atrium' }) }
    );
    expect(pubRes.status).toBe(200);
    const pubBody = (await pubRes.json()) as {
      establishment: { name: string };
      scenes: unknown[];
      hotspots: unknown[];
    };
    expect(pubBody.establishment.name).toBe("Hôtel Le Palmier d'Or");
    expect(pubBody.scenes).toHaveLength(2);
    expect(pubBody.hotspots).toHaveLength(3);

    const draftRes = await publicTourGet(
      new NextRequest(
        'http://localhost:3000/api/public/tours/palmier-spa-draft'
      ),
      { params: Promise.resolve({ qrCodeSlug: 'palmier-spa-draft' }) }
    );
    expect(draftRes.status).toBe(404);
  });

  it('génère les codes QR PNG/SVG pour les visites publiées et protège les brouillons', async () => {
    currentCookieToken = undefined;

    const pngRes = await publicQrGet(
      new NextRequest(
        'http://localhost:3000/api/public/tours/palmier-atrium/qr?format=png'
      ),
      { params: Promise.resolve({ qrCodeSlug: 'palmier-atrium' }) }
    );
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get('content-type')).toBe('image/png');
    const pngBytes = Buffer.from(await pngRes.arrayBuffer());
    // Signature magique PNG
    expect(pngBytes.subarray(0, 4).toString('hex')).toBe('89504e47');

    const svgRes = await publicQrGet(
      new NextRequest(
        'http://localhost:3000/api/public/tours/palmier-atrium/qr?format=svg&download=1'
      ),
      { params: Promise.resolve({ qrCodeSlug: 'palmier-atrium' }) }
    );
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get('content-type')).toContain('image/svg+xml');
    expect(svgRes.headers.get('content-disposition')).toContain(
      'qr-palmier-atrium.svg'
    );
    const svgText = await svgRes.text();
    expect(svgText).toContain('<svg');

    // Brouillon refusé sans connexion
    const draftQrAnon = await publicQrGet(
      new NextRequest(
        'http://localhost:3000/api/public/tours/palmier-spa-draft/qr'
      ),
      { params: Promise.resolve({ qrCodeSlug: 'palmier-spa-draft' }) }
    );
    expect(draftQrAnon.status).toBe(404);

    // Brouillon accessible au propriétaire
    await loginAs('aminata.kone@palmierdor.example');
    const draftQrOwner = await publicQrGet(
      new NextRequest(
        'http://localhost:3000/api/public/tours/palmier-spa-draft/qr'
      ),
      { params: Promise.resolve({ qrCodeSlug: 'palmier-spa-draft' }) }
    );
    expect(draftQrOwner.status).toBe(200);
    await logoutCurrent();
  });

  it('active automatiquement un nouvel établissement lors de la publication de sa première visite', async () => {
    currentCookieToken = undefined;
    const ownerEmail = `step5.owner.${crypto.randomUUID()}@quantis-test.example`;

    const regRes = await registerPost(
      new NextRequest('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'partner',
          fullName: 'Kader Traoré',
          email: ownerEmail,
          password: 'PartnerStep5Password2026!',
          establishmentName: 'Pavillon Assinie Step 5',
          establishmentType: 'hotel',
          city: 'Assinie',
          country: 'CI',
        }),
      })
    );
    expect(regRes.status).toBe(201);
    currentCookieToken = regRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    const regBody = (await regRes.json()) as {
      user: { id: string };
      activeMembership: { establishmentId: string; establishmentStatus: string };
    };
    const estId = regBody.activeMembership.establishmentId;
    createdUserIds.push(regBody.user.id);
    createdEstablishmentIds.push(estId);
    expect(regBody.activeMembership.establishmentStatus).toBe('draft');

    // Crée une visite + une scène
    const tourRes = await toursPost(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/tours`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Atrium Assinie' }),
        }
      ),
      { params: Promise.resolve({ establishmentId: estId }) }
    );
    expect(tourRes.status).toBe(201);
    const { tour } = (await tourRes.json()) as {
      tour: { id: string; qrCodeSlug: string };
    };

    const formData = new FormData();
    formData.append('title', 'Entrée Principale');
    formData.append('roomCategory', 'lobby');
    formData.append(
      'file',
      new File([new Uint8Array(samplePanorama)], 'entree.png', {
        type: 'image/png',
      })
    );
    const sceneRes = await scenesPost(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tour.id}/scenes`,
        { method: 'POST', body: formData }
      ),
      { params: Promise.resolve({ establishmentId: estId, tourId: tour.id }) }
    );
    expect(sceneRes.status).toBe(201);

    // Publie la visite -> doit activer automatiquement l'établissement
    const pubRes = await tourPatch(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tour.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPublished: true }),
        }
      ),
      { params: Promise.resolve({ establishmentId: estId, tourId: tour.id }) }
    );
    expect(pubRes.status).toBe(200);
    await logoutCurrent();

    // Accessible publiquement immédiatement
    const publicCheck = await publicTourGet(
      new NextRequest(
        `http://localhost:3000/api/public/tours/${tour.qrCodeSlug}`
      ),
      { params: Promise.resolve({ qrCodeSlug: tour.qrCodeSlug }) }
    );
    expect(publicCheck.status).toBe(200);
  });

  it('gère les demandes de capture publiques et authentifiées avec isolation RLS', async () => {
    currentCookieToken = undefined;

    // 1. Demande publique anonyme -> 201, mais GET anonyme -> 401
    const anonPost = await capturePost(
      new NextRequest('http://localhost:3000/api/capture-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName: 'Restaurant Le Lagune Test',
          establishmentType: 'restaurant',
          city: 'Grand-Bassam',
          contactName: 'Yasmine Diabaté',
          contactPhone: '+225 07 12 00 99 88',
          estimatedRoomsCount: 4,
        }),
      })
    );
    expect(anonPost.status).toBe(201);
    const anonBody = (await anonPost.json()) as {
      request: { id: string; status: string };
    };
    createdCaptureIds.push(anonBody.request.id);
    expect(anonBody.request.status).toBe('pending');

    const anonGet = await captureGet(
      new NextRequest('http://localhost:3000/api/capture-requests')
    );
    expect(anonGet.status).toBe(401);

    // 2. Client connecté dépose une demande et ne voit que les siennes
    await loginAs('claire.client@quantis-demo.example');
    const clientPost = await capturePost(
      new NextRequest('http://localhost:3000/api/capture-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName: 'Maison Hôtes Cocody',
          establishmentType: 'hotel',
          city: 'Abidjan',
          contactName: 'Claire Touré',
          contactPhone: '+225 01 02 03 04 05',
        }),
      })
    );
    expect(clientPost.status).toBe(201);
    const clientBody = (await clientPost.json()) as {
      request: { id: string };
    };
    createdCaptureIds.push(clientBody.request.id);

    const clientGet = await captureGet(
      new NextRequest('http://localhost:3000/api/capture-requests')
    );
    expect(clientGet.status).toBe(200);
    const clientList = (await clientGet.json()) as {
      requests: Array<{ id: string }>;
    };
    expect(clientList.requests.some((r) => r.id === clientBody.request.id)).toBe(
      true
    );
    expect(clientList.requests.some((r) => r.id === anonBody.request.id)).toBe(
      false
    );
    await logoutCurrent();

    // 3. Propriétaire attache une demande à son établissement et vérifie l'isolation
    await loginAs('aminata.kone@palmierdor.example');
    const ownerPost = await capturePost(
      new NextRequest('http://localhost:3000/api/capture-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName: "Hôtel Le Palmier d'Or",
          establishmentType: 'hotel_restaurant',
          city: 'Abidjan',
          contactName: 'Aminata Koné',
          contactPhone: '+225 07 00 11 22 33',
          forActiveEstablishment: true,
        }),
      })
    );
    expect(ownerPost.status).toBe(201);
    const ownerBody = (await ownerPost.json()) as { request: { id: string } };
    createdCaptureIds.push(ownerBody.request.id);

    const ownerGetEst = await captureGet(
      new NextRequest(
        `http://localhost:3000/api/capture-requests?establishmentId=${SEED_IDS.establishments.palmier}`
      )
    );
    expect(ownerGetEst.status).toBe(200);
    const ownerList = (await ownerGetEst.json()) as {
      requests: Array<{ id: string }>;
    };
    expect(ownerList.requests.some((r) => r.id === ownerBody.request.id)).toBe(
      true
    );
    await logoutCurrent();

    // Un autre établissement ne peut pas consulter les demandes de Palmier d'Or
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossGet = await captureGet(
      new NextRequest(
        `http://localhost:3000/api/capture-requests?establishmentId=${SEED_IDS.establishments.palmier}`
      )
    );
    expect(crossGet.status).toBe(403);
  });
});

