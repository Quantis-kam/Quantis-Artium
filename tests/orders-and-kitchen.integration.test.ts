import crypto from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import {
  auditLogs,
  establishments,
  menuCategories,
  menuItems,
  orders,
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
import { GET as kitchenStreamGet } from '@/app/api/establishments/[establishmentId]/kitchen/stream/route';
import { PATCH as patchOrderRoute } from '@/app/api/establishments/[establishmentId]/orders/[orderId]/route';
import { GET as listOrdersRoute } from '@/app/api/establishments/[establishmentId]/orders/route';
import { GET as publicMenuQrGet } from '@/app/api/public/establishments/[slug]/menu/qr/route';
import { GET as trackOrderRoute } from '@/app/api/public/establishments/[slug]/orders/[orderId]/route';
import { POST as createPublicOrderRoute } from '@/app/api/public/establishments/[slug]/orders/route';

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

describe('Phase 2 Module 2.2 — Commandes QR, suivi HMAC et écran cuisine temps réel', () => {
  const createdOrderIds: string[] = [];
  const createdMenuItemIds: string[] = [];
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

    if (createdOrderIds.length > 0) {
      await adminDb.delete(orders).where(inArray(orders.id, createdOrderIds));
    }
    if (createdMenuItemIds.length > 0) {
      await adminDb
        .delete(menuItems)
        .where(inArray(menuItems.id, createdMenuItemIds));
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

  it('calcule les totaux côté serveur, protège le suivi par jeton HMAC et gère le QR de table', async () => {
    currentCookieToken = undefined;

    // 1. Commande sur place valide avec calcul serveur (2 x 9500 + 1 x 2500 = 21500 XOF)
    const createRes = await createPublicOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'dine_in',
            tableLabel: 'Table 08',
            customerName: 'Aïcha Konaté',
            customerPhone: '+225 07 11 22 33 44',
            notes: 'Sans piment',
            items: [
              {
                menuItemId: SEED_IDS.menuItems.palmierGarbaRoyal,
                quantity: 2,
              },
              {
                menuItemId: SEED_IDS.menuItems.palmierBissapFrais,
                quantity: 1,
              },
            ],
          }),
        }
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      order: {
        id: string;
        orderNumber: string;
        status: string;
        serviceMode: string;
        tableLabel: string | null;
        totalMinor: number;
        currency: string;
        trackingToken: string;
        items: Array<{ itemName: string; quantity: number; lineTotalMinor: number }>;
      };
    };
    createdOrderIds.push(createdJson.order.id);
    expect(createdJson.order.status).toBe('confirmed');
    expect(createdJson.order.totalMinor).toBe(21500);
    expect(createdJson.order.currency).toBe('XOF');
    expect(createdJson.order.tableLabel).toBe('Table 08');
    expect(createdJson.order.items).toHaveLength(2);
    expect(createdJson.order.trackingToken.length).toBeGreaterThan(20);
    // Aucun numéro de téléphone ne doit apparaître sur le reçu public
    expect('customerPhone' in createdJson.order).toBe(false);

    // 2. Suivi sans jeton ou mauvais jeton -> 404 ; avec jeton valide -> 200
    const noTokenRes = await trackOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders/${createdJson.order.id}`
      ),
      { params: Promise.resolve({ slug: palmierSlug, orderId: createdJson.order.id }) }
    );
    expect(noTokenRes.status).toBe(404);

    const wrongTokenRes = await trackOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders/${createdJson.order.id}?token=bad-token-1234567890`
      ),
      { params: Promise.resolve({ slug: palmierSlug, orderId: createdJson.order.id }) }
    );
    expect(wrongTokenRes.status).toBe(404);

    const validTrackRes = await trackOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders/${createdJson.order.id}?token=${encodeURIComponent(
          createdJson.order.trackingToken
        )}`
      ),
      { params: Promise.resolve({ slug: palmierSlug, orderId: createdJson.order.id }) }
    );
    expect(validTrackRes.status).toBe(200);

    // 3. Rejette un plat d'un autre établissement (404)
    const crossItemOrderRes = await createPublicOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'takeaway',
            customerName: 'Intrusion Menu',
            customerPhone: '+225 01 02 03 04',
            items: [
              {
                menuItemId: SEED_IDS.menuItems.escaleThieboudienne,
                quantity: 1,
              },
            ],
          }),
        }
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(crossItemOrderRes.status).toBe(404);

    // 4. Rejette un plat indisponible (409 CONFLICT)
    const unavailableItemId = crypto.randomUUID();
    createdMenuItemIds.push(unavailableItemId);
    await withEstablishmentContext(SEED_IDS.establishments.palmier, async (tx) => {
      const [cat] = await tx
        .select({ id: menuCategories.id })
        .from(menuCategories)
        .limit(1);
      await tx.insert(menuItems).values({
        id: unavailableItemId,
        establishmentId: SEED_IDS.establishments.palmier,
        categoryId: cat!.id,
        name: 'Langouste épuisée',
        priceMinor: 18000,
        currency: 'XOF',
        isAvailable: false,
      });
    });

    const unavailableRes = await createPublicOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'takeaway',
            customerName: 'Client Test',
            customerPhone: '+225 01 02 03 04',
            items: [{ menuItemId: unavailableItemId, quantity: 1 }],
          }),
        }
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(unavailableRes.status).toBe(409);

    // 5. Rejette une commande sur un établissement en brouillon (404)
    const partnerEmail = `order.draft.${crypto.randomUUID()}@quantis-test.example`;
    const regRes = await registerPost(
      new NextRequest('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'partner',
          email: partnerEmail,
          password: DEMO_PASSWORD,
          fullName: 'Chef Brouillon',
          establishmentName: `Table Brouillon ${Date.now()}`,
          establishmentType: 'restaurant',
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

    const draftOrderRes = await createPublicOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${regJson.activeMembership.establishmentSlug}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'takeaway',
            customerName: 'Client Brouillon',
            customerPhone: '+225 01 02 03 04',
            items: [
              {
                menuItemId: SEED_IDS.menuItems.palmierGarbaRoyal,
                quantity: 1,
              },
            ],
          }),
        }
      ),
      { params: Promise.resolve({ slug: regJson.activeMembership.establishmentSlug }) }
    );
    expect(draftOrderRes.status).toBe(404);

    // 6. QR Code dédié à une table (?table=Table+08)
    const tableQrRes = await publicMenuQrGet(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/menu/qr?format=png&download=1&table=Table+08`
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(tableQrRes.status).toBe(200);
    expect(tableQrRes.headers.get('content-disposition')).toContain(
      'Table-08.png'
    );
  });

  it('applique RBAC + RLS sur les commandes cuisine, diffuse les événements SSE et fait progresser les tickets', async () => {
    // 1. Cross-tenant interdit (Moussa d'Escale sur Palmier -> 403)
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossList = await listOrdersRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(crossList.status).toBe(403);

    const crossStream = await kitchenStreamGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/kitchen/stream`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(crossStream.status).toBe(403);
    await logoutCurrent();

    // 2. Client refusé sur la cuisine -> 403
    await loginAs('claire.client@quantis-demo.example');
    const clientList = await listOrdersRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(clientList.status).toBe(403);
    await logoutCurrent();

    // 3. Création d'une nouvelle commande à emporter puis pilotage par le staff (Nadia)
    const takeawayRes = await createPublicOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'takeaway',
            customerName: 'Koffi Yao',
            customerPhone: '+225 01 99 88 77 66',
            items: [
              {
                menuItemId: SEED_IDS.menuItems.palmierPouletBraise,
                quantity: 2,
              },
            ],
          }),
        }
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(takeawayRes.status).toBe(201);
    const takeawayJson = (await takeawayRes.json()) as {
      order: { id: string; orderNumber: string; trackingToken: string };
    };
    createdOrderIds.push(takeawayJson.order.id);

    // 4. Staff (Nadia) accède au flux SSE temps réel + liste ses commandes isolées
    await loginAs('nadia.bamba@palmierdor.example');

    const staffListRes = await listOrdersRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(staffListRes.status).toBe(200);
    const staffListJson = (await staffListRes.json()) as {
      orders: Array<{ id: string; establishmentId: string; orderNumber: string }>;
    };
    expect(
      staffListJson.orders.every(
        (o) => o.establishmentId === SEED_IDS.establishments.palmier
      )
    ).toBe(true);
    expect(
      staffListJson.orders.some((o) => o.id === takeawayJson.order.id)
    ).toBe(true);
    expect(
      staffListJson.orders.some(
        (o) => o.id === SEED_IDS.orders.escaleDineInConfirmed
      )
    ).toBe(false);

    // Ouvre le flux SSE et vérifie réception de l'événement temps réel lors d'un PATCH
    const streamController = new AbortController();
    const sseRes = await kitchenStreamGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/kitchen/stream`,
        { signal: streamController.signal }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();

    const firstChunk = await reader.read();
    const readyText = decoder.decode(firstChunk.value);
    expect(readyText).toContain('event: ready');

    // Progression confirmed -> preparing
    const prepRes = await patchOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders/${takeawayJson.order.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'preparing' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: takeawayJson.order.id,
        }),
      }
    );
    expect(prepRes.status).toBe(200);

    const secondChunk = await reader.read();
    const eventText = decoder.decode(secondChunk.value);
    expect(eventText).toContain('event: order');
    expect(eventText).toContain(takeawayJson.order.orderNumber);
    expect(eventText).toContain('preparing');

    streamController.abort();
    await reader.cancel();

    // preparing -> ready -> served
    const readyRes = await patchOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders/${takeawayJson.order.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'ready' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: takeawayJson.order.id,
        }),
      }
    );
    expect(readyRes.status).toBe(200);
    const readyJson = (await readyRes.json()) as {
      order: { status: string; readyAt: string | null };
    };
    expect(readyJson.order.readyAt).toBeTruthy();

    const servedRes = await patchOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders/${takeawayJson.order.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'served' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: takeawayJson.order.id,
        }),
      }
    );
    expect(servedRes.status).toBe(200);

    // Transition invalide served -> preparing (409)
    const invalidRes = await patchOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders/${takeawayJson.order.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'preparing' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: takeawayJson.order.id,
        }),
      }
    );
    expect(invalidRes.status).toBe(409);

    await logoutCurrent();

    // Vérifier que le suivi client voit bien 'served' sans session connectée
    const finalTrackRes = await trackOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders/${takeawayJson.order.id}?token=${encodeURIComponent(
          takeawayJson.order.trackingToken
        )}`
      ),
      { params: Promise.resolve({ slug: palmierSlug, orderId: takeawayJson.order.id }) }
    );
    expect(finalTrackRes.status).toBe(200);
    const finalTrackJson = (await finalTrackRes.json()) as {
      order: { status: string; servedAt: string | null };
    };
    expect(finalTrackJson.order.status).toBe('served');
    expect(finalTrackJson.order.servedAt).toBeTruthy();

    // Vérifier les traces d'audit
    const logs = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) =>
        tx
          .select({ action: auditLogs.action })
          .from(auditLogs)
          .where(
            and(
              eq(auditLogs.establishmentId, SEED_IDS.establishments.palmier),
              eq(auditLogs.targetId, takeawayJson.order.id)
            )
          )
    );
    expect(logs.some((l) => l.action === 'order.created')).toBe(true);
    expect(logs.some((l) => l.action === 'order.status_updated')).toBe(true);
  });
});

