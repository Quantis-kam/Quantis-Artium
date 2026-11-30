import { inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { tours } from '@/db/schema';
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
import {
  DELETE as tourDelete,
  GET as tourGet,
  PATCH as tourPatch,
} from '@/app/api/establishments/[establishmentId]/tours/[tourId]/route';
import {
  DELETE as hotspotDelete,
  PATCH as hotspotPatch,
} from '@/app/api/establishments/[establishmentId]/tours/[tourId]/scenes/[sceneId]/hotspots/[hotspotId]/route';
import {
  GET as hotspotsGet,
  POST as hotspotsPost,
} from '@/app/api/establishments/[establishmentId]/tours/[tourId]/scenes/[sceneId]/hotspots/route';
import { PATCH as scenePatch } from '@/app/api/establishments/[establishmentId]/tours/[tourId]/scenes/[sceneId]/route';
import { POST as scenesPost } from '@/app/api/establishments/[establishmentId]/tours/[tourId]/scenes/route';
import { POST as toursPost } from '@/app/api/establishments/[establishmentId]/tours/route';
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

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Éditeur de visites 360°, points cliquables et publication (Étape 4)', () => {
  const createdTourIds: string[] = [];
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
    if (createdTourIds.length > 0) {
      await adminDb.delete(tours).where(inArray(tours.id, createdTourIds));
    }
    await closeDbConnections();
  });

  it('gère le cycle complet : scènes, angle de vue, hotspots, publication RBAC et suppression', async () => {
    currentCookieToken = undefined;
    const estId = SEED_IDS.establishments.palmier;

    // 1. Le propriétaire crée une visite vide
    await loginAs('aminata.kone@palmierdor.example');
    const createTourRes = await toursPost(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours`,
        'POST',
        { title: 'Visite Éditeur Étape 4' }
      ),
      { params: Promise.resolve({ establishmentId: estId }) }
    );
    expect(createTourRes.status).toBe(201);
    const { tour: createdTour } = (await createTourRes.json()) as {
      tour: { id: string };
    };
    const tourId = createdTour.id;
    createdTourIds.push(tourId);

    // Impossible de publier une visite sans scène prête (400)
    const emptyPublishRes = await tourPatch(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}`,
        'PATCH',
        { isPublished: true }
      ),
      { params: Promise.resolve({ establishmentId: estId, tourId }) }
    );
    expect(emptyPublishRes.status).toBe(400);

    // 2. Upload de 2 scènes (Hall & Terrasse)
    const uploadScene = async (title: string) => {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('roomCategory', 'lobby');
      formData.append(
        'file',
        new File([new Uint8Array(samplePanorama)], `${title}.png`, {
          type: 'image/png',
        })
      );
      const res = await scenesPost(
        new NextRequest(
          `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes`,
          { method: 'POST', body: formData }
        ),
        { params: Promise.resolve({ establishmentId: estId, tourId }) }
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as {
        scene: { id: string; thumbnailUrl: string };
      };
      return body.scene;
    };

    const sceneHall = await uploadScene('Hall');
    const sceneTerrace = await uploadScene('Terrasse');
    await logoutCurrent();

    // 3. Le personnel (staff) ajuste l'angle et crée des hotspots, mais ne peut pas publier
    await loginAs('nadia.bamba@palmierdor.example');

    const angleRes = await scenePatch(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes/${sceneHall.id}`,
        'PATCH',
        { initialYaw: 1.25, initialPitch: -0.12 }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          tourId,
          sceneId: sceneHall.id,
        }),
      }
    );
    expect(angleRes.status).toBe(200);
    const angleBody = (await angleRes.json()) as {
      scene: { initialYaw: number; initialPitch: number };
    };
    expect(angleBody.scene.initialYaw).toBe(1.25);
    expect(angleBody.scene.initialPitch).toBe(-0.12);

    // Création hotspot de navigation Hall -> Terrasse
    const navHotspotRes = await hotspotsPost(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes/${sceneHall.id}/hotspots`,
        'POST',
        {
          kind: 'navigation',
          targetSceneId: sceneTerrace.id,
          label: 'Aller sur la terrasse',
          yaw: 0.75,
          pitch: -0.05,
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          tourId,
          sceneId: sceneHall.id,
        }),
      }
    );
    expect(navHotspotRes.status).toBe(201);
    const { hotspot: navHotspot } = (await navHotspotRes.json()) as {
      hotspot: { id: string; targetSceneId: string | null };
    };
    expect(navHotspot.targetSceneId).toBe(sceneTerrace.id);

    // Rejette auto-boucle sur la même scène
    const selfLoopRes = await hotspotsPost(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes/${sceneHall.id}/hotspots`,
        'POST',
        {
          kind: 'navigation',
          targetSceneId: sceneHall.id,
          label: 'Boucle invalide',
          yaw: 0,
          pitch: 0,
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          tourId,
          sceneId: sceneHall.id,
        }),
      }
    );
    expect(selfLoopRes.status).toBe(400);

    // Rejette un lien vers une scène d'un autre établissement
    const crossTargetRes = await hotspotsPost(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes/${sceneHall.id}/hotspots`,
        'POST',
        {
          kind: 'navigation',
          targetSceneId: SEED_IDS.scenes.escaleLounge,
          label: 'Lien inter-tenant interdit',
          yaw: 0,
          pitch: 0,
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          tourId,
          sceneId: sceneHall.id,
        }),
      }
    );
    expect(crossTargetRes.status).toBe(400);

    // Le personnel ne peut pas publier la visite (403)
    const staffPublishRes = await tourPatch(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}`,
        'PATCH',
        { isPublished: true }
      ),
      { params: Promise.resolve({ establishmentId: estId, tourId }) }
    );
    expect(staffPublishRes.status).toBe(403);

    // Modification d'un hotspot de navigation vers info efface targetSceneId
    const patchHotspotRes = await hotspotPatch(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes/${sceneHall.id}/hotspots/${navHotspot.id}`,
        'PATCH',
        {
          kind: 'info',
          label: 'Accueil réception',
          description: 'Ouvert 24h/24',
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          tourId,
          sceneId: sceneHall.id,
          hotspotId: navHotspot.id,
        }),
      }
    );
    expect(patchHotspotRes.status).toBe(200);
    const patchedHotspot = (await patchHotspotRes.json()) as {
      hotspot: { kind: string; targetSceneId: string | null };
    };
    expect(patchedHotspot.hotspot.kind).toBe('info');
    expect(patchedHotspot.hotspot.targetSceneId).toBeNull();

    // Liste et suppression du hotspot
    const listRes = await hotspotsGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes/${sceneHall.id}/hotspots`
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          tourId,
          sceneId: sceneHall.id,
        }),
      }
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { hotspots: unknown[] };
    expect(listBody.hotspots).toHaveLength(1);

    const delHotspotRes = await hotspotDelete(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes/${sceneHall.id}/hotspots/${navHotspot.id}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          tourId,
          sceneId: sceneHall.id,
          hotspotId: navHotspot.id,
        }),
      }
    );
    expect(delHotspotRes.status).toBe(200);
    await logoutCurrent();

    // 4. Un propriétaire d'un autre établissement est bloqué (403)
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossHotspotRes = await hotspotsPost(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}/scenes/${sceneHall.id}/hotspots`,
        'POST',
        {
          kind: 'info',
          label: 'Intrusion',
          yaw: 0,
          pitch: 0,
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          tourId,
          sceneId: sceneHall.id,
        }),
      }
    );
    expect(crossHotspotRes.status).toBe(403);
    await logoutCurrent();

    // 5. Le gérant (manager) publie la visite et change la scène d'entrée
    await loginAs('karim.diallo@palmierdor.example');
    const publishRes = await tourPatch(
      jsonRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}`,
        'PATCH',
        { isPublished: true, initialSceneId: sceneTerrace.id }
      ),
      { params: Promise.resolve({ establishmentId: estId, tourId }) }
    );
    expect(publishRes.status).toBe(200);
    const publishBody = (await publishRes.json()) as {
      tour: { isPublished: boolean; initialSceneId: string };
    };
    expect(publishBody.tour.isPublished).toBe(true);
    expect(publishBody.tour.initialSceneId).toBe(sceneTerrace.id);

    // Lecture complète tour + scènes + hotspots
    const fullTourRes = await tourGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}`
      ),
      { params: Promise.resolve({ establishmentId: estId, tourId }) }
    );
    expect(fullTourRes.status).toBe(200);

    // Un gérant ne peut pas supprimer la visite entière (403 -> réservé au propriétaire)
    const managerDeleteTour = await tourDelete(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}`,
        { method: 'DELETE' }
      ),
      { params: Promise.resolve({ establishmentId: estId, tourId }) }
    );
    expect(managerDeleteTour.status).toBe(403);
    await logoutCurrent();

    // Une fois publiée, le média de la scène devient accessible publiquement
    const thumbKeySegments = sceneHall.thumbnailUrl
      .replace('/api/media/', '')
      .split('/');
    const publicMediaRes = await mediaGet(
      new NextRequest(`http://localhost:3000${sceneHall.thumbnailUrl}`),
      { params: Promise.resolve({ key: thumbKeySegments }) }
    );
    expect(publicMediaRes.status).toBe(200);
    expect(publicMediaRes.headers.get('cache-control')).toContain('public');

    // 6. Le propriétaire supprime la visite et nettoie le stockage
    await loginAs('aminata.kone@palmierdor.example');
    const ownerDeleteTour = await tourDelete(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/tours/${tourId}`,
        { method: 'DELETE' }
      ),
      { params: Promise.resolve({ establishmentId: estId, tourId }) }
    );
    expect(ownerDeleteTour.status).toBe(200);
    expect(
      await getStorageAdapter().exists(thumbKeySegments.join('/'))
    ).toBe(false);
  });
});

