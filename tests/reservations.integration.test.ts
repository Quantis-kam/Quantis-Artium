import crypto from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import {
  auditLogs,
  bookableResources,
  establishments,
  reservations,
  users,
} from '@/db/schema';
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
import { POST as registerPost } from '@/app/api/auth/register/route';
import { PATCH as patchReservationRoute } from '@/app/api/establishments/[establishmentId]/reservations/[reservationId]/route';
import {
  GET as listReservationsRoute,
  POST as createBackofficeReservationRoute,
} from '@/app/api/establishments/[establishmentId]/reservations/route';
import {
  DELETE as deleteResourceRoute,
  PATCH as patchResourceRoute,
} from '@/app/api/establishments/[establishmentId]/resources/[resourceId]/route';
import {
  GET as listResourcesRoute,
  POST as createResourceRoute,
} from '@/app/api/establishments/[establishmentId]/resources/route';
import { GET as trackReservationRoute } from '@/app/api/public/establishments/[slug]/reservations/[reservationId]/route';
import { GET as checkAvailabilityRoute } from '@/app/api/public/establishments/[slug]/reservations/availability/route';
import { POST as createPublicReservationRoute } from '@/app/api/public/establishments/[slug]/reservations/route';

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

describe('Phase 2 Module 2.3 — Ressources réservables, anti-chevauchement et planning', () => {
  const createdResourceIds: string[] = [];
  const createdReservationIds: string[] = [];
  const createdEstablishmentIds: string[] = [];
  const createdUserIds: string[] = [];
  let palmierSlug = '';

  beforeAll(async () => {
    await runMigrations();
    await runSeed();

    const estRows = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) =>
        tx
          .select({ slug: establishments.slug })
          .from(establishments)
          .where(eq(establishments.id, SEED_IDS.establishments.palmier))
          .limit(1)
    );
    palmierSlug = estRows[0]?.slug ?? '';
    expect(palmierSlug.length).toBeGreaterThan(0);
  });

  afterAll(async () => {
    await logoutCurrent();
    const { db: adminDb } = getAdminDb();

    if (createdReservationIds.length > 0) {
      await adminDb
        .delete(reservations)
        .where(inArray(reservations.id, createdReservationIds));
    }
    if (createdResourceIds.length > 0) {
      await adminDb
        .delete(bookableResources)
        .where(inArray(bookableResources.id, createdResourceIds));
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

  it('applique RBAC + RLS sur les ressources réservables et le lien vers les scènes 360°', async () => {
    // 1. Cross-tenant refusé (Moussa d'Escale sur Palmier -> 403)
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossList = await listResourcesRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/resources`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(crossList.status).toBe(403);
    await logoutCurrent();

    // 2. Client refusé sur la gestion back-office -> 403
    await loginAs('claire.client@quantis-demo.example');
    const clientRes = await listReservationsRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reservations`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(clientRes.status).toBe(403);
    await logoutCurrent();

    // 3. Gérant (Karim) crée une ressource liée à une scène 360° de Palmier, rejette scène d'Escale & doublon
    await loginAs('karim.diallo@palmierdor.example');

    const badSceneRes = await createResourceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/resources`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'table',
            code: 'T-BAD-SCENE',
            name: 'Table Inter-tenant',
            capacity: 4,
            basePriceMinor: 0,
            currency: 'XOF',
            sceneId: SEED_IDS.scenes.escaleDining,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(badSceneRes.status).toBe(404);

    const uniqueCode = `T-TST-${Date.now().toString().slice(-4)}`;
    const createRes = await createResourceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/resources`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'table',
            code: uniqueCode,
            name: 'Table Jardin Test',
            capacity: 4,
            basePriceMinor: 0,
            currency: 'XOF',
            sceneId: SEED_IDS.scenes.palmierLobby,
            isActive: true,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      resource: { id: string; code: string; sceneTitle: string | null };
    };
    createdResourceIds.push(createdJson.resource.id);
    expect(createdJson.resource.sceneTitle).toBeTruthy();

    // Doublon code -> 409 CONFLICT
    const dupRes = await createResourceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/resources`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'table',
            code: uniqueCode,
            name: 'Doublon',
            capacity: 2,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(dupRes.status).toBe(409);

    // Mise à jour et suppression
    const patchRes = await patchResourceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/resources/${createdJson.resource.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ capacity: 6 }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          resourceId: createdJson.resource.id,
        }),
      }
    );
    expect(patchRes.status).toBe(200);

    const delRes = await deleteResourceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/resources/${createdJson.resource.id}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          resourceId: createdJson.resource.id,
        }),
      }
    );
    expect(delRes.status).toBe(200);
    await logoutCurrent();
  });

  it('empêche toute double réservation concurrente (FOR UPDATE), vérifie disponibilités et suivi HMAC', async () => {
    // Crée une ressource dédiée aux tests de créneaux
    await loginAs('karim.diallo@palmierdor.example');
    const raceCode = `S-RACE-${Date.now().toString().slice(-4)}`;
    const createRes = await createResourceRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/resources`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'suite',
            code: raceCode,
            name: 'Suite Concurrence Test',
            capacity: 2,
            basePriceMinor: 120000,
            currency: 'XOF',
            isActive: true,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(createRes.status).toBe(201);
    const { resource } = (await createRes.json()) as {
      resource: { id: string };
    };
    createdResourceIds.push(resource.id);
    await logoutCurrent();

    // Fenêtre future J+10 à 14h -> J+12 à 11h
    const start1 = new Date(Date.now() + 10 * 24 * 3600_000);
    start1.setUTCHours(14, 0, 0, 0);
    const end1 = new Date(start1.getTime() + 45 * 3600_000);

    // 1. Vérifier disponibilité avant réservation (2 pers -> OK, 4 pers -> capacityMatch: false)
    const availBefore = await checkAvailabilityRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/reservations/availability?startsAt=${encodeURIComponent(
          start1.toISOString()
        )}&endsAt=${encodeURIComponent(
          end1.toISOString()
        )}&kind=suite&partySize=2`
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(availBefore.status).toBe(200);
    const availJson = (await availBefore.json()) as {
      resources: Array<{ id: string; available: boolean }>;
    };
    expect(availJson.resources.find((r) => r.id === resource.id)?.available).toBe(
      true
    );

    const availTooLarge = await checkAvailabilityRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/reservations/availability?startsAt=${encodeURIComponent(
          start1.toISOString()
        )}&endsAt=${encodeURIComponent(
          end1.toISOString()
        )}&kind=suite&partySize=4`
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    const tooLargeJson = (await availTooLarge.json()) as {
      resources: Array<{ id: string; available: boolean; capacityMatch: boolean }>;
    };
    const foundLarge = tooLargeJson.resources.find((r) => r.id === resource.id);
    expect(foundLarge?.capacityMatch).toBe(false);
    expect(foundLarge?.available).toBe(false);

    // 2. Deux réservations simultanées sur la MÊME suite et le MÊME créneau -> exactement 1 succès (201) et 1 conflit (409)
    const makeBookingReq = (guestName: string) =>
      createPublicReservationRoute(
        new NextRequest(
          `http://localhost:3000/api/public/establishments/${palmierSlug}/reservations`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: 'suite',
              resourceId: resource.id,
              guestName,
              guestPhone: '+225 07 12 34 56 78',
              partySize: 2,
              startsAt: start1.toISOString(),
              endsAt: end1.toISOString(),
            }),
          }
        ),
        { params: Promise.resolve({ slug: palmierSlug }) }
      );

    const [resA, resB] = await Promise.all([
      makeBookingReq('Client A'),
      makeBookingReq('Client B'),
    ]);
    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winnerRes = resA.status === 201 ? resA : resB;
    const winnerJson = (await winnerRes.json()) as {
      reservation: {
        id: string;
        reservationCode: string;
        status: string;
        trackingToken: string;
      };
    };
    createdReservationIds.push(winnerJson.reservation.id);
    expect(winnerJson.reservation.status).toBe('pending');
    expect('guestPhone' in winnerJson.reservation).toBe(false);

    // 3. Suivi public sans jeton -> 404 ; avec jeton -> 200
    const noTok = await trackReservationRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/reservations/${winnerJson.reservation.id}`
      ),
      {
        params: Promise.resolve({
          slug: palmierSlug,
          reservationId: winnerJson.reservation.id,
        }),
      }
    );
    expect(noTok.status).toBe(404);

    // 4. Créneau enchaîné juste à la fin (start2 === end1) -> autorisé (201)
    const end2 = new Date(end1.getTime() + 24 * 3600_000);
    const backToBackRes = await createPublicReservationRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/reservations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'suite',
            resourceId: resource.id,
            guestName: 'Client Enchaîné',
            guestPhone: '+225 05 99 88 77 66',
            partySize: 2,
            startsAt: end1.toISOString(),
            endsAt: end2.toISOString(),
          }),
        }
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(backToBackRes.status).toBe(201);
    const btbJson = (await backToBackRes.json()) as {
      reservation: { id: string };
    };
    createdReservationIds.push(btbJson.reservation.id);

    // 5. Staff (Nadia) confirme puis annule la première réservation -> le créneau redevient réservable !
    await loginAs('nadia.bamba@palmierdor.example');

    const confirmRes = await patchReservationRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reservations/${winnerJson.reservation.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'confirmed' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          reservationId: winnerJson.reservation.id,
        }),
      }
    );
    expect(confirmRes.status).toBe(200);

    // Le suivi public reflète maintenant 'confirmed'
    const validTok = await trackReservationRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/reservations/${winnerJson.reservation.id}?token=${encodeURIComponent(
          winnerJson.reservation.trackingToken
        )}`
      ),
      {
        params: Promise.resolve({
          slug: palmierSlug,
          reservationId: winnerJson.reservation.id,
        }),
      }
    );
    expect(validTok.status).toBe(200);
    const tokJson = (await validTok.json()) as {
      reservation: { status: string };
    };
    expect(tokJson.reservation.status).toBe('confirmed');

    // Annulation -> libère l'inventaire
    const cancelRes = await patchReservationRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reservations/${winnerJson.reservation.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'cancelled' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          reservationId: winnerJson.reservation.id,
        }),
      }
    );
    expect(cancelRes.status).toBe(200);

    // Réservation manuelle back-office sur le créneau désormais libéré -> 201
    const manualRes = await createBackofficeReservationRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reservations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'suite',
            resourceId: resource.id,
            guestName: 'Réservation Téléphone',
            guestPhone: '+225 01 23 45 67 89',
            partySize: 2,
            startsAt: start1.toISOString(),
            endsAt: end1.toISOString(),
            status: 'confirmed',
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(manualRes.status).toBe(201);
    const manualJson = (await manualRes.json()) as {
      reservation: { id: string };
    };
    createdReservationIds.push(manualJson.reservation.id);

    // 6. Établissement en brouillon bloqué (404)
    const partnerEmail = `rsv.draft.${crypto.randomUUID()}@quantis-test.example`;
    await logoutCurrent();
    const regRes = await registerPost(
      new NextRequest('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'partner',
          email: partnerEmail,
          password: DEMO_PASSWORD,
          fullName: 'Hôtel Brouillon',
          establishmentName: `Riad Brouillon ${Date.now()}`,
          establishmentType: 'hotel',
          city: 'Abidjan',
        }),
      })
    );
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as {
      user: { id: string };
      activeMembership: { establishmentId: string; establishmentSlug: string };
    };
    createdUserIds.push(regJson.user.id);
    createdEstablishmentIds.push(regJson.activeMembership.establishmentId);
    currentCookieToken = undefined;

    const draftAvail = await checkAvailabilityRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${regJson.activeMembership.establishmentSlug}/reservations/availability?startsAt=${encodeURIComponent(
          start1.toISOString()
        )}&endsAt=${encodeURIComponent(end1.toISOString())}`
      ),
      { params: Promise.resolve({ slug: regJson.activeMembership.establishmentSlug }) }
    );
    expect(draftAvail.status).toBe(404);

    // Audit trace
    const logs = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) =>
        tx
          .select({ action: auditLogs.action })
          .from(auditLogs)
          .where(
            and(
              eq(auditLogs.establishmentId, SEED_IDS.establishments.palmier),
              eq(auditLogs.targetId, winnerJson.reservation.id)
            )
          )
    );
    expect(logs.some((l) => l.action === 'reservation.created')).toBe(true);
    expect(logs.some((l) => l.action === 'reservation.updated')).toBe(true);
  });
});

