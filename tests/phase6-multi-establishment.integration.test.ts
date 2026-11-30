import { eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { establishments, subscriptions, tours } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';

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
import { GET as meRoute } from '@/app/api/auth/me/route';
import { PATCH as patchPlatformRoute } from '@/app/api/establishments/[establishmentId]/platform/route';
import {
  GET as listEstablishmentsRoute,
  POST as createEstablishmentRoute,
} from '@/app/api/establishments/route';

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

describe('Phase 6 Production — Multi-établissements Groupe (création, bascule & isolation RLS)', () => {
  const createdEstablishmentIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await logoutCurrent();
    const { db } = getAdminDb();

    if (createdEstablishmentIds.length > 0) {
      await db
        .delete(establishments)
        .where(inArray(establishments.id, createdEstablishmentIds));
    }

    await db
      .update(establishments)
      .set({ plan: 'pro' })
      .where(eq(establishments.id, SEED_IDS.establishments.escale));
    await db
      .update(subscriptions)
      .set({
        plan: 'pro',
        monthlyPriceMinor: 59000,
        whiteLabelEnabled: false,
        publicApiEnabled: false,
      })
      .where(eq(subscriptions.establishmentId, SEED_IDS.establishments.escale));

    await closeDbConnections();
  });

  it('refuse la création sans session (401), sous forfait non Groupe (403) ou pour un gérant (403)', async () => {
    await logoutCurrent();

    const unauth = await createEstablishmentRoute(
      new NextRequest('http://localhost:3000/api/establishments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName: 'Annexe Refusée',
          establishmentType: 'restaurant',
          city: 'Dakar',
          country: 'SN',
        }),
      })
    );
    expect(unauth.status).toBe(401);

    // Propriétaire sous forfait Pro -> refusé (403)
    await loginAs('moussa.ndiaye@escalelagune.example');
    const proRes = await createEstablishmentRoute(
      new NextRequest('http://localhost:3000/api/establishments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName: 'Annexe Sous Pro',
          establishmentType: 'restaurant',
          city: 'Dakar',
          country: 'SN',
        }),
      })
    );
    expect(proRes.status).toBe(403);

    // Gérant -> refusé (403)
    await loginAs('karim.diallo@palmierdor.example');
    const managerRes = await createEstablishmentRoute(
      new NextRequest('http://localhost:3000/api/establishments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName: 'Annexe Gérant',
          establishmentType: 'hotel',
          city: 'Abidjan',
          country: 'CI',
        }),
      })
    );
    expect(managerRes.status).toBe(403);
  });

  it('autorise un propriétaire Groupe à créer un nouvel établissement, bascule la session et préserve RLS', async () => {
    await loginAs('moussa.ndiaye@escalelagune.example');
    const escaleId = SEED_IDS.establishments.escale;

    const upgradeRes = await patchPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/platform`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'change_subscription',
            payload: { plan: 'groupe', billingCycle: 'monthly' },
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: escaleId }) }
    );
    expect(upgradeRes.status).toBe(200);

    const createRes = await createEstablishmentRoute(
      new NextRequest('http://localhost:3000/api/establishments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName: 'Escale Annexe Plateau',
          establishmentType: 'restaurant',
          city: 'Dakar',
          country: 'SN',
          description: 'Annexe affaires au cœur du Plateau.',
          email: 'plateau@escalelagune.example',
        }),
      })
    );
    expect(createRes.status).toBe(201);

    const createBody = (await createRes.json()) as {
      establishment: {
        id: string;
        slug: string;
        name: string;
        plan: string;
        status: string;
      };
    };
    const newId = createBody.establishment.id;
    createdEstablishmentIds.push(newId);
    expect(createBody.establishment.name).toBe('Escale Annexe Plateau');
    expect(createBody.establishment.plan).toBe('groupe');
    expect(createBody.establishment.status).toBe('draft');

    // La session active pointe désormais sur le nouvel établissement et liste les 2 établissements
    const meRes = await meRoute();
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as {
      activeMembership: { establishmentId: string } | null;
      memberships: Array<{ establishmentId: string; role: string }>;
    };
    expect(meBody.activeMembership?.establishmentId).toBe(newId);
    expect(
      meBody.memberships.some((m) => m.establishmentId === escaleId)
    ).toBe(true);
    expect(
      meBody.memberships.some(
        (m) => m.establishmentId === newId && m.role === 'owner'
      )
    ).toBe(true);

    const listRes = await listEstablishmentsRoute();
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      establishments: Array<{ id: string }>;
    };
    expect(listBody.establishments.some((e) => e.id === newId)).toBe(true);

    // L'abonnement Groupe est bien initialisé pour le nouveau site et aucune visite de site 1 ne fuit via RLS
    const newSiteData = await withEstablishmentContext(newId, async (tx) => {
      const subRows = await tx.select().from(subscriptions);
      const tourRows = await tx.select().from(tours);
      return { subRows, tourRows };
    });
    expect(newSiteData.subRows).toHaveLength(1);
    expect(newSiteData.subRows[0]?.plan).toBe('groupe');
    expect(newSiteData.subRows[0]?.whiteLabelEnabled).toBe(true);
    expect(newSiteData.tourRows).toHaveLength(0);
  });
});

