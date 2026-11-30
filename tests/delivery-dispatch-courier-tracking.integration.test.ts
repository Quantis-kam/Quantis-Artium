import { and, desc, eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { notificationLogs, orders } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  completeDeliveryProofFieldsSchema,
  courierLocationUpdateSchema,
  courierUpdateStatusSchema,
  dispatchDeliverySchema,
} from '@/lib/delivery/schemas';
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
import { POST as dispatchDeliveryRoute } from '@/app/api/establishments/[establishmentId]/deliveries/[deliveryId]/dispatch/route';
import { POST as updateLocationRoute } from '@/app/api/establishments/[establishmentId]/deliveries/[deliveryId]/location/route';
import {
  GET as getBackofficeProofRoute,
  POST as submitProofRoute,
} from '@/app/api/establishments/[establishmentId]/deliveries/[deliveryId]/proof/route';
import { PATCH as updateDeliveryStatusRoute } from '@/app/api/establishments/[establishmentId]/deliveries/[deliveryId]/status/route';
import { GET as listDeliveriesRoute } from '@/app/api/establishments/[establishmentId]/deliveries/route';
import { GET as deliveriesStreamRoute } from '@/app/api/establishments/[establishmentId]/deliveries/stream/route';
import { GET as publicProofRoute } from '@/app/api/public/establishments/[slug]/orders/[orderId]/proof/route';
import { GET as trackOrderRoute } from '@/app/api/public/establishments/[slug]/orders/[orderId]/route';
import { GET as publicOrderStreamRoute } from '@/app/api/public/establishments/[slug]/orders/[orderId]/stream/route';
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

async function readChunkFromStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs = 3000
): Promise<string> {
  const decoder = new TextDecoder();
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('SSE read timeout')), timeoutMs)
  );
  const res = await Promise.race([reader.read(), timeoutPromise]);
  return res.value ? decoder.decode(res.value) : '';
}

describe('Phase 4 Module 4.2 — Répartition, app livreur, suivi SSE et preuve OTP/photo', () => {
  const createdOrderIds: string[] = [];
  const createdStoragePrefixes: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await logoutCurrent();
    const { db: adminDb } = getAdminDb();

    if (createdOrderIds.length > 0) {
      await adminDb.delete(orders).where(inArray(orders.id, createdOrderIds));
    }

    const storage = getStorageAdapter();
    for (const prefix of createdStoragePrefixes) {
      await storage.deletePrefix(prefix);
    }

    await closeDbConnections();
  });

  it('valide les schémas Zod de répartition, statut, GPS et preuve de livraison', () => {
    expect(dispatchDeliverySchema.parse({ mode: 'auto' }).mode).toBe('auto');
    expect(() =>
      dispatchDeliverySchema.parse({ mode: 'manual' })
    ).toThrow();

    expect(
      courierUpdateStatusSchema.parse({
        status: 'en_route',
        lat: 5.36,
        lng: -3.99,
      }).status
    ).toBe('en_route');

    expect(() =>
      courierLocationUpdateSchema.parse({ lat: 120, lng: -4 })
    ).toThrow();

    expect(
      completeDeliveryProofFieldsSchema.parse({
        otpCode: '4829',
        recipientName: 'Client',
      }).otpCode
    ).toBe('4829');

    expect(() =>
      completeDeliveryProofFieldsSchema.parse({ otpCode: 'abc' })
    ).toThrow();
  });

  it('exécute le flux complet : répartition, suivi SSE, GPS, notifications FR et preuve OTP + photo', async () => {
    await logoutCurrent();

    // 1. Le client passe une commande en livraison
    const createRes = await createPublicOrderRoute(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'delivery',
            deliveryZoneId: SEED_IDS.deliveryZones.palmierCocody,
            deliveryAddress: 'Cocody Angré 8e Tranche, Villa 18',
            deliveryLandmarks: 'Près du carrefour prière',
            customerName: 'Mariam Coulibaly',
            customerPhone: '+225 07 55 44 33 22',
            paymentProvider: 'cash_on_site',
            items: [
              {
                menuItemId: SEED_IDS.menuItems.palmierBissapFrais,
                quantity: 2,
              },
            ],
          }),
        }
      ),
      { params: Promise.resolve({ slug: 'hotel-le-palmier-dor' }) }
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      order: {
        id: string;
        orderNumber: string;
        trackingToken: string;
        delivery: {
          id: string;
          status: string;
          deliveryOtpCode: string;
        };
      };
    };
    const orderId = createdJson.order.id;
    const deliveryId = createdJson.order.delivery.id;
    const realOtp = createdJson.order.delivery.deliveryOtpCode;
    const trackingToken = createdJson.order.trackingToken;

    createdOrderIds.push(orderId);
    createdStoragePrefixes.push(
      `${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/`
    );

    // 2. Flux public SSE & photo preuve protégés contre accès anonyme / mauvais token
    const badStreamRes = await publicOrderStreamRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders/${orderId}/stream?token=invalid-token`
      ),
      {
        params: Promise.resolve({ slug: 'hotel-le-palmier-dor', orderId }),
      }
    );
    expect(badStreamRes.status).toBe(404);

    // 3. Sans authentification -> 401 sur la liste courses
    const unauthRes = await listDeliveriesRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(unauthRes.status).toBe(401);

    // 4. Cross-tenant Escale -> 403
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossListRes = await listDeliveriesRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(crossListRes.status).toBe(403);

    // 5. Staff ne peut pas répartir (403)
    await loginAs('nadia.bamba@palmierdor.example');
    const staffDispatchRes = await dispatchDeliveryRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/dispatch`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'auto' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          deliveryId,
        }),
      }
    );
    expect(staffDispatchRes.status).toBe(403);

    // 6. Manager lance la répartition automatique puis manuelle sur Nadia (staff lié)
    await loginAs('karim.diallo@palmierdor.example');
    const autoDispatchRes = await dispatchDeliveryRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/dispatch`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'auto' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          deliveryId,
        }),
      }
    );
    expect(autoDispatchRes.status).toBe(200);
    const autoJson = (await autoDispatchRes.json()) as {
      delivery: { status: string; driverId: string | null };
    };
    expect(autoJson.delivery.status).toBe('assigned');
    expect(autoJson.delivery.driverId).toBeTruthy();

    // Réaffectation explicite vers Nadia pour tester son accès livreur 'mine'
    const manualDispatchRes = await dispatchDeliveryRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/dispatch`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'manual',
            driverId: SEED_IDS.deliveryDrivers.palmierCourierStaff,
          }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          deliveryId,
        }),
      }
    );
    expect(manualDispatchRes.status).toBe(200);

    // Ouvrir les 2 flux SSE (établissement + client public)
    const estController = new AbortController();
    const estStreamRes = await deliveriesStreamRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/stream`,
        { signal: estController.signal }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(estStreamRes.status).toBe(200);
    const estReader = estStreamRes.body!.getReader();
    const estReadyChunk = await readChunkFromStream(estReader);
    expect(estReadyChunk).toContain('event: ready');

    const pubController = new AbortController();
    const pubStreamRes = await publicOrderStreamRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders/${orderId}/stream?token=${encodeURIComponent(trackingToken)}`,
        { signal: pubController.signal }
      ),
      {
        params: Promise.resolve({ slug: 'hotel-le-palmier-dor', orderId }),
      }
    );
    expect(pubStreamRes.status).toBe(200);
    const pubReader = pubStreamRes.body!.getReader();
    const pubReadyChunk = await readChunkFromStream(pubReader);
    expect(pubReadyChunk).toContain('event: ready');

    // 7. Nadia (livreur) progresse : accepted -> picked_up -> en_route + GPS
    await loginAs('nadia.bamba@palmierdor.example');

    const mineListRes = await listDeliveriesRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries?scope=mine`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(mineListRes.status).toBe(200);
    const mineJson = (await mineListRes.json()) as {
      deliveries: Array<{ id: string }>;
    };
    expect(mineJson.deliveries.some((d) => d.id === deliveryId)).toBe(true);

    for (const nextStatus of ['accepted', 'picked_up', 'en_route'] as const) {
      const stRes = await updateDeliveryStatusRoute(
        new NextRequest(
          `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/status`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: nextStatus }),
          }
        ),
        {
          params: Promise.resolve({
            establishmentId: SEED_IDS.establishments.palmier,
            deliveryId,
          }),
        }
      );
      expect(stRes.status).toBe(200);
    }

    const gpsRes = await updateLocationRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/location`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat: 5.35512, lng: -3.98841 }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          deliveryId,
        }),
      }
    );
    expect(gpsRes.status).toBe(200);

    // Vérifier que les événements SSE temps réel ont été reçus sur les 2 canaux
    const estEventChunk = await readChunkFromStream(estReader);
    expect(estEventChunk).toContain('event: delivery');
    expect(estEventChunk).toContain(deliveryId);

    const pubEventChunk = await readChunkFromStream(pubReader);
    expect(pubEventChunk).toContain('event: delivery');
    expect(pubEventChunk).toContain(orderId);

    estController.abort();
    pubController.abort();

    // Suivi client HTTP voit GPS + statut en_route
    const trackMidRes = await trackOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders/${orderId}?token=${encodeURIComponent(trackingToken)}`
      ),
      {
        params: Promise.resolve({ slug: 'hotel-le-palmier-dor', orderId }),
      }
    );
    const trackMidJson = (await trackMidRes.json()) as {
      order: {
        delivery: {
          status: string;
          driverLat: number | null;
          driverLng: number | null;
        };
      };
    };
    expect(trackMidJson.order.delivery.status).toBe('en_route');
    expect(trackMidJson.order.delivery.driverLat).toBeCloseTo(5.35512, 4);
    expect(trackMidJson.order.delivery.driverLng).toBeCloseTo(-3.98841, 4);

    // 8. Preuve de livraison : rejet sans OTP ni photo + rejet mauvais OTP
    const emptyProofRes = await submitProofRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/proof`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ recipientName: 'Mariam' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          deliveryId,
        }),
      }
    );
    expect(emptyProofRes.status).toBe(400);

    const wrongOtp = realOtp === '0000' ? '9999' : '0000';
    const badOtpRes = await submitProofRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/proof`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ otpCode: wrongOtp }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          deliveryId,
        }),
      }
    );
    expect(badOtpRes.status).toBe(400);

    // 9. Soumission preuve valide avec OTP réel + photo PNG réelle -> WebP via Sharp
    const samplePng = await sharp({
      create: {
        width: 320,
        height: 240,
        channels: 3,
        background: { r: 24, g: 98, b: 74 },
      },
    })
      .png()
      .toBuffer();

    const proofForm = new FormData();
    proofForm.set('otpCode', realOtp);
    proofForm.set('recipientName', 'Mariam Coulibaly');
    proofForm.set('notes', 'Remise devant le portail');
    proofForm.set(
      'photo',
      new File([new Uint8Array(samplePng)], 'remise.png', { type: 'image/png' })
    );

    const okProofRes = await submitProofRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/proof`,
        {
          method: 'POST',
          body: proofForm,
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          deliveryId,
        }),
      }
    );
    expect(okProofRes.status).toBe(200);
    const okProofJson = (await okProofRes.json()) as {
      delivery: {
        status: string;
        orderStatus: string;
        proofVerifiedOtp: boolean;
        hasProofPhoto: boolean;
      };
    };
    expect(okProofJson.delivery.status).toBe('delivered');
    expect(okProofJson.delivery.orderStatus).toBe('served');
    expect(okProofJson.delivery.proofVerifiedOtp).toBe(true);
    expect(okProofJson.delivery.hasProofPhoto).toBe(true);

    // Vérifier l'accès protégé à la photo (back-office + client HMAC vs mauvais token)
    const backofficePhotoRes = await getBackofficeProofRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/deliveries/${deliveryId}/proof`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          deliveryId,
        }),
      }
    );
    expect(backofficePhotoRes.status).toBe(200);
    expect(backofficePhotoRes.headers.get('content-type')).toBe('image/webp');

    const badPublicPhotoRes = await publicProofRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders/${orderId}/proof?token=bad-token`
      ),
      {
        params: Promise.resolve({ slug: 'hotel-le-palmier-dor', orderId }),
      }
    );
    expect(badPublicPhotoRes.status).toBe(404);

    const goodPublicPhotoRes = await publicProofRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders/${orderId}/proof?token=${encodeURIComponent(trackingToken)}`
      ),
      {
        params: Promise.resolve({ slug: 'hotel-le-palmier-dor', orderId }),
      }
    );
    expect(goodPublicPhotoRes.status).toBe(200);
    expect(goodPublicPhotoRes.headers.get('content-type')).toBe('image/webp');

    // Vérifier la journalisation des notifications livraison FR
    const { db: adminDb } = getAdminDb();
    const notifs = await adminDb
      .select({ templateKey: notificationLogs.templateKey })
      .from(notificationLogs)
      .where(
        and(
          eq(notificationLogs.establishmentId, SEED_IDS.establishments.palmier),
          eq(notificationLogs.orderId, orderId)
        )
      )
      .orderBy(desc(notificationLogs.createdAt));

    const keys = notifs.map((n) => n.templateKey);
    expect(keys).toContain('delivery_assigned_fr');
    expect(keys).toContain('delivery_en_route_fr');
    expect(keys).toContain('delivery_delivered_fr');
  });
});

