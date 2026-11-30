import { and, eq, inArray, sql } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { closeDbConnections, getAdminDb, getDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import {
  deliveries,
  deliveryDrivers,
  deliveryZones,
  orders,
} from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  createDeliveryDriverSchema,
  createDeliveryZoneSchema,
} from '@/lib/delivery/schemas';
import { generateDeliveryOtpCode } from '@/lib/delivery/otp';
import {
  canTransitionDeliveryStatus,
  getNextCourierDeliveryStatus,
} from '@/lib/delivery/state-machine';
import { createPublicOrderSchema } from '@/lib/orders/schemas';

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
  DELETE as deleteDriverRoute,
  PATCH as patchDriverRoute,
} from '@/app/api/establishments/[establishmentId]/delivery/drivers/[driverId]/route';
import {
  GET as listDriversRoute,
  POST as createDriverRoute,
} from '@/app/api/establishments/[establishmentId]/delivery/drivers/route';
import {
  DELETE as deleteZoneRoute,
  PATCH as patchZoneRoute,
} from '@/app/api/establishments/[establishmentId]/delivery/zones/[zoneId]/route';
import {
  GET as listZonesRoute,
  POST as createZoneRoute,
} from '@/app/api/establishments/[establishmentId]/delivery/zones/route';
import { GET as listOrdersRoute } from '@/app/api/establishments/[establishmentId]/orders/route';
import { GET as publicZonesRoute } from '@/app/api/public/establishments/[slug]/delivery-zones/route';
import { GET as trackOrderRoute } from '@/app/api/public/establishments/[slug]/orders/[orderId]/route';
import { POST as createPublicOrderRoute } from '@/app/api/public/establishments/[slug]/orders/route';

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

describe('Phase 4 Module 4.1 — Schéma livraison (RLS/RBAC), zones, livreurs et commande', () => {
  const createdOrderIds: string[] = [];
  const createdZoneIds: string[] = [];
  const createdDriverIds: string[] = [];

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
    if (createdZoneIds.length > 0) {
      await adminDb
        .delete(deliveryZones)
        .where(inArray(deliveryZones.id, createdZoneIds));
    }
    if (createdDriverIds.length > 0) {
      await adminDb
        .delete(deliveryDrivers)
        .where(inArray(deliveryDrivers.id, createdDriverIds));
    }

    await closeDbConnections();
  });

  it('valide les schémas Zod livraison et la machine à états des courses', () => {
    const validZone = createDeliveryZoneSchema.parse({
      name: 'Bietry & Zone 4',
      feeMinor: 2000,
      minOrderMinor: 7000,
      currency: 'XOF',
      estimatedMinutes: 35,
    });
    expect(validZone.feeMinor).toBe(2000);

    expect(() =>
      createDeliveryZoneSchema.parse({
        name: 'Zone invalide',
        feeMinor: -100,
        estimatedMinutes: 2,
      })
    ).toThrow();

    const validDriver = createDeliveryDriverSchema.parse({
      fullName: 'Koffi Yao',
      phone: '+225 07 44 55 66 77',
      vehicleType: 'moto',
    });
    expect(validDriver.vehicleType).toBe('moto');

    expect(() =>
      createPublicOrderSchema.parse({
        serviceMode: 'delivery',
        customerName: 'Awa Koné',
        customerPhone: '+225 07 00 11 22 33',
        items: [{ menuItemId: SEED_IDS.menuItems.palmierBissapFrais, quantity: 1 }],
      })
    ).toThrow(/zone de livraison|adresse/i);

    expect(canTransitionDeliveryStatus('pending_dispatch', 'assigned')).toBe(
      true
    );
    expect(canTransitionDeliveryStatus('pending_dispatch', 'delivered')).toBe(
      false
    );
    expect(getNextCourierDeliveryStatus('assigned')).toBe('accepted');
    expect(getNextCourierDeliveryStatus('en_route')).toBe('delivered');
    expect(getNextCourierDeliveryStatus('delivered')).toBeNull();
    expect(generateDeliveryOtpCode()).toMatch(/^\d{4}$/);
  });

  it('applique ENABLE + FORCE ROW LEVEL SECURITY et protège adresses/livreurs sans fuite', async () => {
    const db = getDb();

    const rlsRows = await db.execute<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(sql`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind = 'r'
        AND c.relname IN ('delivery_zones', 'delivery_drivers', 'deliveries')
      ORDER BY c.relname
    `);
    expect(rlsRows).toEqual([
      {
        relname: 'deliveries',
        relrowsecurity: true,
        relforcerowsecurity: true,
      },
      {
        relname: 'delivery_drivers',
        relrowsecurity: true,
        relforcerowsecurity: true,
      },
      {
        relname: 'delivery_zones',
        relrowsecurity: true,
        relforcerowsecurity: true,
      },
    ]);

    // Fail-closed sans contexte
    const [z0, d0, dl0] = await Promise.all([
      db.select().from(deliveryZones),
      db.select().from(deliveryDrivers),
      db.select().from(deliveries),
    ]);
    expect(z0).toHaveLength(0);
    expect(d0).toHaveLength(0);
    expect(dl0).toHaveLength(0);

    // Lecture publique : zones actives visibles, mais 0 livreur et 0 course exposés
    const pubData = await withPublicReadContext(async (tx) => {
      const z = await tx.select({ id: deliveryZones.id }).from(deliveryZones);
      const d = await tx
        .select({ id: deliveryDrivers.id })
        .from(deliveryDrivers);
      const dl = await tx.select({ id: deliveries.id }).from(deliveries);
      return { z, d, dl };
    });
    expect(pubData.z.length).toBeGreaterThanOrEqual(4);
    expect(pubData.d).toHaveLength(0);
    expect(pubData.dl).toHaveLength(0);

    // Rejet écriture cross-tenant (RLS 42501)
    let rlsCode: string | undefined;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(deliveryZones).values({
            establishmentId: SEED_IDS.establishments.escale,
            name: 'Piratage zone',
            feeMinor: 0,
            minOrderMinor: 0,
            currency: 'XOF',
            estimatedMinutes: 15,
          });
        }
      );
    } catch (err) {
      rlsCode = getPgErrorCode(err);
    }
    expect(rlsCode).toBe('42501');
  });

  it('protège les routes back-office zones et livreurs par RBAC et isolation tenant', async () => {
    await logoutCurrent();
    const unauthZones = await listZonesRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/zones`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(unauthZones.status).toBe(401);

    // Cross-tenant Escale -> 403 sur Palmier
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossZones = await listZonesRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/zones`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(crossZones.status).toBe(403);

    // Staff Palmier peut lire (200) mais ne peut pas gérer zones/livreurs (403)
    await loginAs('nadia.bamba@palmierdor.example');
    const staffZones = await listZonesRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/zones`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(staffZones.status).toBe(200);

    const staffDrivers = await listDriversRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/drivers`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(staffDrivers.status).toBe(200);

    const staffCreateZone = await createZoneRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/zones`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Zone Refusée',
            feeMinor: 1000,
            minOrderMinor: 2000,
          }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(staffCreateZone.status).toBe(403);

    // Manager Palmier crée, modifie et supprime une zone et un livreur
    await loginAs('karim.diallo@palmierdor.example');
    const createZoneRes = await createZoneRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/zones`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Bingerville Test',
            feeMinor: 3000,
            minOrderMinor: 10000,
            currency: 'XOF',
            estimatedMinutes: 45,
          }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(createZoneRes.status).toBe(201);
    const createdZoneJson = (await createZoneRes.json()) as {
      zone: { id: string; feeMinor: number };
    };
    createdZoneIds.push(createdZoneJson.zone.id);
    expect(createdZoneJson.zone.feeMinor).toBe(3000);

    const patchZoneRes = await patchZoneRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/zones/${createdZoneJson.zone.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ feeMinor: 3500, isActive: false }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          zoneId: createdZoneJson.zone.id,
        }),
      }
    );
    expect(patchZoneRes.status).toBe(200);

    const delZoneRes = await deleteZoneRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/zones/${createdZoneJson.zone.id}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          zoneId: createdZoneJson.zone.id,
        }),
      }
    );
    expect(delZoneRes.status).toBe(200);

    const createDriverRes = await createDriverRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/drivers`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: 'Bakary Cissé',
            phone: '+225 07 88 11 22 33',
            vehicleType: 'velo',
          }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(createDriverRes.status).toBe(201);
    const createdDriverJson = (await createDriverRes.json()) as {
      driver: { id: string; isAvailable: boolean };
    };
    createdDriverIds.push(createdDriverJson.driver.id);

    const patchDriverRes = await patchDriverRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/drivers/${createdDriverJson.driver.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isAvailable: false }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          driverId: createdDriverJson.driver.id,
        }),
      }
    );
    expect(patchDriverRes.status).toBe(200);

    const delDriverRes = await deleteDriverRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/delivery/drivers/${createdDriverJson.driver.id}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          driverId: createdDriverJson.driver.id,
        }),
      }
    );
    expect(delDriverRes.status).toBe(200);
  });

  it('calcule les frais de livraison côté serveur, vérifie le minimum de zone et génère le code OTP client', async () => {
    await logoutCurrent();

    // 1. Zones publiques visibles pour Palmier
    const pubZonesRes = await publicZonesRoute(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/delivery-zones'
      ),
      { params: Promise.resolve({ slug: 'hotel-le-palmier-dor' }) }
    );
    expect(pubZonesRes.status).toBe(200);
    const pubZonesJson = (await pubZonesRes.json()) as {
      zones: Array<{ id: string; name: string; feeMinor: number }>;
    };
    expect(pubZonesJson.zones).toHaveLength(2);

    // 2. Rejet si minimum de zone non atteint (2 500 < 5 000 FCFA pour Cocody)
    const belowMinRes = await createPublicOrderRoute(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'delivery',
            deliveryZoneId: SEED_IDS.deliveryZones.palmierCocody,
            deliveryAddress: 'Cocody Riviera 3, rue 12',
            customerName: 'Salimata Touré',
            customerPhone: '+225 07 22 33 44 55',
            paymentProvider: 'cash_on_site',
            items: [
              {
                menuItemId: SEED_IDS.menuItems.palmierBissapFrais,
                quantity: 1,
              },
            ],
          }),
        }
      ),
      { params: Promise.resolve({ slug: 'hotel-le-palmier-dor' }) }
    );
    expect(belowMinRes.status).toBe(400);

    // 3. Rejet si la zone appartient à un autre établissement (Escale sur Palmier)
    const foreignZoneRes = await createPublicOrderRoute(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'delivery',
            deliveryZoneId: SEED_IDS.deliveryZones.escaleAlmadies,
            deliveryAddress: 'Almadies, Dakar',
            customerName: 'Salimata Touré',
            customerPhone: '+225 07 22 33 44 55',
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
    expect(foreignZoneRes.status).toBe(400);

    // 4. Commande livraison valide (2 x 2 500 + frais Cocody 1 500 = 6 500 FCFA)
    const validDeliveryRes = await createPublicOrderRoute(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'delivery',
            deliveryZoneId: SEED_IDS.deliveryZones.palmierCocody,
            deliveryAddress: 'Cocody Riviera Golf, villa 42',
            deliveryLandmarks: 'Face à la résidence lagunaire',
            customerName: 'Salimata Touré',
            customerPhone: '+225 07 22 33 44 55',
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
    expect(validDeliveryRes.status).toBe(201);
    const createdOrderJson = (await validDeliveryRes.json()) as {
      order: {
        id: string;
        serviceMode: string;
        deliveryFeeMinor: number;
        totalMinor: number;
        trackingToken: string;
        delivery: {
          id: string;
          status: string;
          feeMinor: number;
          deliveryAddress: string;
          deliveryOtpCode: string;
          zoneName: string;
        } | null;
      };
    };
    createdOrderIds.push(createdOrderJson.order.id);

    expect(createdOrderJson.order.serviceMode).toBe('delivery');
    expect(createdOrderJson.order.deliveryFeeMinor).toBe(1500);
    expect(createdOrderJson.order.totalMinor).toBe(6500);
    expect(createdOrderJson.order.delivery?.status).toBe('pending_dispatch');
    expect(createdOrderJson.order.delivery?.deliveryOtpCode).toMatch(/^\d{4}$/);

    // 5. Suivi HMAC retourne la course + code OTP client
    const trackRes = await trackOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/orders/${createdOrderJson.order.id}?token=${encodeURIComponent(
          createdOrderJson.order.trackingToken
        )}`
      ),
      {
        params: Promise.resolve({
          slug: 'hotel-le-palmier-dor',
          orderId: createdOrderJson.order.id,
        }),
      }
    );
    expect(trackRes.status).toBe(200);
    const trackedJson = (await trackRes.json()) as {
      order: {
        delivery: { deliveryOtpCode: string; zoneName: string } | null;
      };
    };
    expect(trackedJson.order.delivery?.deliveryOtpCode).toBe(
      createdOrderJson.order.delivery?.deliveryOtpCode
    );

    // 6. Vue back-office cuisine voit l'adresse mais JAMAIS le code OTP secret
    await loginAs('karim.diallo@palmierdor.example');
    const kitchenOrdersRes = await listOrdersRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders?serviceMode=delivery`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(kitchenOrdersRes.status).toBe(200);
    const kitchenJson = (await kitchenOrdersRes.json()) as {
      orders: Array<{
        id: string;
        delivery: Record<string, unknown> | null;
      }>;
    };
    const matchedOrder = kitchenJson.orders.find(
      (o) => o.id === createdOrderJson.order.id
    );
    expect(matchedOrder).toBeDefined();
    expect(matchedOrder?.delivery).toBeTruthy();
    expect(matchedOrder?.delivery).not.toHaveProperty('deliveryOtpCode');

    // Vérifier la persistance en base
    const { db: adminDb } = getAdminDb();
    const deliveryRows = await adminDb
      .select()
      .from(deliveries)
      .where(
        and(
          eq(deliveries.establishmentId, SEED_IDS.establishments.palmier),
          eq(deliveries.orderId, createdOrderJson.order.id)
        )
      );
    expect(deliveryRows).toHaveLength(1);
  });
});

