import crypto from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb, getDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import {
  auditLogs,
  bookableResources,
  establishments,
  menuCategories,
  menuItems,
  notificationLogs,
  orderItems,
  orders,
  paymentTransactions,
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
import {
  DELETE as deleteCategoryRoute,
  PATCH as patchCategoryRoute,
} from '@/app/api/establishments/[establishmentId]/menu/categories/[categoryId]/route';
import { POST as createCategoryRoute } from '@/app/api/establishments/[establishmentId]/menu/categories/route';
import {
  DELETE as deleteItemRoute,
  PATCH as patchItemRoute,
} from '@/app/api/establishments/[establishmentId]/menu/items/[itemId]/route';
import { POST as createItemRoute } from '@/app/api/establishments/[establishmentId]/menu/items/route';
import { GET as getEstablishmentMenuRoute } from '@/app/api/establishments/[establishmentId]/menu/route';
import { GET as publicMenuQrGet } from '@/app/api/public/establishments/[slug]/menu/qr/route';
import { GET as publicMenuGet } from '@/app/api/public/establishments/[slug]/menu/route';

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

describe('Phase 2 Module 2.1 — Schéma RLS/FK, RBAC et API Menu QR', () => {
  const createdCategoryIds: string[] = [];
  const createdItemIds: string[] = [];
  const createdOrderIds: string[] = [];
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

    if (createdItemIds.length > 0) {
      await adminDb
        .delete(menuItems)
        .where(inArray(menuItems.id, createdItemIds));
    }
    if (createdCategoryIds.length > 0) {
      await adminDb
        .delete(menuCategories)
        .where(inArray(menuCategories.id, createdCategoryIds));
    }
    if (createdOrderIds.length > 0) {
      await adminDb.delete(orders).where(inArray(orders.id, createdOrderIds));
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

  it('active ENABLE + FORCE ROW LEVEL SECURITY et le mode fail-closed sur les 8 nouvelles tables Phase 2', async () => {
    const db = getDb();
    const expectedTables = [
      'menu_categories',
      'menu_items',
      'orders',
      'order_items',
      'bookable_resources',
      'reservations',
      'payment_transactions',
      'notification_logs',
    ];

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
        AND c.relname IN (
          'menu_categories',
          'menu_items',
          'orders',
          'order_items',
          'bookable_resources',
          'reservations',
          'payment_transactions',
          'notification_logs'
        )
    `);

    const byName = new Map(rlsRows.map((row) => [row.relname, row]));
    for (const tableName of expectedTables) {
      const info = byName.get(tableName);
      expect(info?.relrowsecurity).toBe(true);
      expect(info?.relforcerowsecurity).toBe(true);
    }

    // Sans contexte d'établissement, aucune ligne ne doit fuiter
    const [cats, items, ords, ordItems, resRows, rsvRows, payRows, notifRows] =
      await Promise.all([
        db.select().from(menuCategories),
        db.select().from(menuItems),
        db.select().from(orders),
        db.select().from(orderItems),
        db.select().from(bookableResources),
        db.select().from(reservations),
        db.select().from(paymentTransactions),
        db.select().from(notificationLogs),
      ]);

    expect(cats).toHaveLength(0);
    expect(items).toHaveLength(0);
    expect(ords).toHaveLength(0);
    expect(ordItems).toHaveLength(0);
    expect(resRows).toHaveLength(0);
    expect(rsvRows).toHaveLength(0);
    expect(payRows).toHaveLength(0);
    expect(notifRows).toHaveLength(0);
  });

  it('bloque les insertions inter-établissements via RLS (42501) et clés étrangères composites (23503)', async () => {
    let rlsCaught: unknown;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.escale,
        async (tx) => {
          await tx.insert(menuCategories).values({
            establishmentId: SEED_IDS.establishments.palmier,
            name: 'Intrusion catégorie',
          });
        }
      );
    } catch (error) {
      rlsCaught = error;
    }
    expect(getPgErrorCode(rlsCaught)).toBe('42501');

    // Vérification FK composites avec le rôle admin
    const { db: adminDb } = getAdminDb();

    const [palmierCat] = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => tx.select({ id: menuCategories.id }).from(menuCategories).limit(1)
    );
    const [palmierResource] = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) =>
        tx.select({ id: bookableResources.id }).from(bookableResources).limit(1)
    );
    expect(palmierCat).toBeDefined();
    expect(palmierResource).toBeDefined();

    // 1. menu_items -> category d'un autre établissement (23503)
    let menuFkCaught: unknown;
    try {
      await adminDb.insert(menuItems).values({
        establishmentId: SEED_IDS.establishments.escale,
        categoryId: palmierCat!.id,
        name: 'Plat inter-tenant interdit',
        priceMinor: 5000,
        currency: 'XOF',
      });
    } catch (error) {
      menuFkCaught = error;
    }
    expect(getPgErrorCode(menuFkCaught)).toBe('23503');

    // 2. order_items -> order d'un autre établissement (23503)
    const testOrderId = crypto.randomUUID();
    createdOrderIds.push(testOrderId);
    await adminDb.insert(orders).values({
      id: testOrderId,
      establishmentId: SEED_IDS.establishments.palmier,
      orderNumber: `TST-${Date.now()}`,
      serviceMode: 'takeaway',
      customerName: 'Test Isolation',
      customerPhone: '+2250101010101',
      totalMinor: 5000,
      currency: 'XOF',
    });

    let orderItemFkCaught: unknown;
    try {
      await adminDb.insert(orderItems).values({
        establishmentId: SEED_IDS.establishments.escale,
        orderId: testOrderId,
        itemName: 'Ligne inter-tenant',
        unitPriceMinor: 5000,
        quantity: 1,
        lineTotalMinor: 5000,
      });
    } catch (error) {
      orderItemFkCaught = error;
    }
    expect(getPgErrorCode(orderItemFkCaught)).toBe('23503');

    // 3. reservations -> resource d'un autre établissement (23503)
    let reservationFkCaught: unknown;
    try {
      await adminDb.insert(reservations).values({
        establishmentId: SEED_IDS.establishments.escale,
        resourceId: palmierResource!.id,
        reservationCode: `RES-${Date.now()}`,
        kind: 'room',
        guestName: 'Test Inter-tenant',
        guestPhone: '+2250202020202',
        startsAt: new Date(Date.now() + 3600_000),
        endsAt: new Date(Date.now() + 7200_000),
      });
    } catch (error) {
      reservationFkCaught = error;
    }
    expect(getPgErrorCode(reservationFkCaught)).toBe('23503');

    // 4. payment_transactions -> order d'un autre établissement (23503)
    let paymentFkCaught: unknown;
    try {
      await adminDb.insert(paymentTransactions).values({
        establishmentId: SEED_IDS.establishments.escale,
        orderId: testOrderId,
        provider: 'wave',
        amountMinor: 5000,
        currency: 'XOF',
      });
    } catch (error) {
      paymentFkCaught = error;
    }
    expect(getPgErrorCode(paymentFkCaught)).toBe('23503');
  });

  it('applique le RBAC (lecture staff, écriture owner/manager, refus cross-tenant) et audite le CRUD du menu', async () => {
    // 1. Cross-tenant refusé (Moussa d'Escale sur Palmier)
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossGet = await getEstablishmentMenuRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(crossGet.status).toBe(403);
    await logoutCurrent();

    // 2. Personnel (Nadia) peut lire le menu mais pas créer ni modifier
    await loginAs('nadia.bamba@palmierdor.example');
    const staffGet = await getEstablishmentMenuRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(staffGet.status).toBe(200);
    const staffBody = (await staffGet.json()) as {
      categories: Array<{ id: string }>;
      items: Array<{ id: string }>;
    };
    expect(staffBody.categories.length).toBeGreaterThanOrEqual(2);
    expect(staffBody.items.length).toBeGreaterThanOrEqual(3);

    const staffCreateCat = await createCategoryRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu/categories`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Tentative Staff' }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(staffCreateCat.status).toBe(403);
    await logoutCurrent();

    // 3. Gérant (Karim) crée une catégorie, un plat, modifie puis nettoie
    await loginAs('karim.diallo@palmierdor.example');

    const createCatRes = await createCategoryRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu/categories`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Desserts & glaces',
            description: 'Douceurs tropicales maison',
            sortOrder: 9,
            isActive: true,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(createCatRes.status).toBe(201);
    const createdCatJson = (await createCatRes.json()) as {
      category: { id: string; name: string; isActive: boolean };
    };
    createdCategoryIds.push(createdCatJson.category.id);
    expect(createdCatJson.category.name).toBe('Desserts & glaces');

    // Tentative de création d'un plat dans une catégorie d'Escale -> 404
    const [escaleCat] = await withEstablishmentContext(
      SEED_IDS.establishments.escale,
      async (tx) => tx.select({ id: menuCategories.id }).from(menuCategories).limit(1)
    );
    const wrongCatItemRes = await createItemRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu/items`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            categoryId: escaleCat!.id,
            name: 'Plat inter-tenant',
            priceMinor: 4000,
            currency: 'XOF',
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(wrongCatItemRes.status).toBe(404);

    // Création d'un plat valide en XOF
    const createItemRes = await createItemRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu/items`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            categoryId: createdCatJson.category.id,
            name: 'Sorbet mangue passion',
            description: 'Mangues fraîches d’Abidjan',
            priceMinor: 4500,
            currency: 'XOF',
            prepTimeMinutes: 10,
            isAvailable: true,
            isFeatured: true,
            sortOrder: 1,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(createItemRes.status).toBe(201);
    const createdItemJson = (await createItemRes.json()) as {
      item: { id: string; priceMinor: number; isAvailable: boolean };
    };
    createdItemIds.push(createdItemJson.item.id);
    expect(createdItemJson.item.priceMinor).toBe(4500);

    // Bascule disponibilité & prix
    const patchItemRes = await patchItemRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu/items/${createdItemJson.item.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            priceMinor: 5000,
            isAvailable: false,
          }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          itemId: createdItemJson.item.id,
        }),
      }
    );
    expect(patchItemRes.status).toBe(200);
    const patchedItemJson = (await patchItemRes.json()) as {
      item: { priceMinor: number; isAvailable: boolean };
    };
    expect(patchedItemJson.item.priceMinor).toBe(5000);
    expect(patchedItemJson.item.isAvailable).toBe(false);

    // Masquage catégorie puis suppression plat et catégorie
    const patchCatRes = await patchCategoryRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu/categories/${createdCatJson.category.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isActive: false }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          categoryId: createdCatJson.category.id,
        }),
      }
    );
    expect(patchCatRes.status).toBe(200);

    const delItemRes = await deleteItemRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu/items/${createdItemJson.item.id}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          itemId: createdItemJson.item.id,
        }),
      }
    );
    expect(delItemRes.status).toBe(200);

    const delCatRes = await deleteCategoryRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/menu/categories/${createdCatJson.category.id}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          categoryId: createdCatJson.category.id,
        }),
      }
    );
    expect(delCatRes.status).toBe(200);

    // Vérifier la trace d'audit
    const recentAudits = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) =>
        tx
          .select({ action: auditLogs.action })
          .from(auditLogs)
          .where(
            and(
              eq(auditLogs.establishmentId, SEED_IDS.establishments.palmier),
              eq(auditLogs.targetId, createdItemJson.item.id)
            )
          )
          .orderBy(desc(auditLogs.createdAt))
    );
    expect(recentAudits.some((a) => a.action === 'menu.item_created')).toBe(
      true
    );
    expect(recentAudits.some((a) => a.action === 'menu.item_deleted')).toBe(
      true
    );

    await logoutCurrent();
  });

  it('expose la carte publique et son QR code pour un établissement actif tout en bloquant les brouillons (404)', async () => {
    currentCookieToken = undefined;

    // 1. Lecture publique de l'établissement actif
    const pubMenuRes = await publicMenuGet(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/menu`
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(pubMenuRes.status).toBe(200);
    const pubMenuJson = (await pubMenuRes.json()) as {
      establishment: { slug: string; name: string };
      publishedTourQrSlug: string | null;
      categories: Array<{ isActive: boolean }>;
      items: Array<{ id: string }>;
    };
    expect(pubMenuJson.establishment.slug).toBe(palmierSlug);
    expect(pubMenuJson.publishedTourQrSlug).toBeTruthy();
    expect(pubMenuJson.categories.length).toBeGreaterThanOrEqual(2);
    expect(pubMenuJson.categories.every((c) => c.isActive)).toBe(true);
    expect(pubMenuJson.items.length).toBeGreaterThanOrEqual(3);

    // 2. QR Code PNG et SVG
    const pngRes = await publicMenuQrGet(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/menu/qr?format=png&download=1`
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get('content-type')).toBe('image/png');
    const pngBytes = Buffer.from(await pngRes.arrayBuffer());
    expect(pngBytes.subarray(0, 4).toString('hex')).toBe('89504e47');

    const svgRes = await publicMenuQrGet(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/menu/qr?format=svg`
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get('content-type')).toContain('image/svg+xml');
    expect(await svgRes.text()).toContain('<svg');

    // 3. Nouvel établissement en brouillon (créé via register partner) inaccessible publiquement
    const partnerEmail = `menu.draft.${crypto.randomUUID()}@quantis-test.example`;
    const registerRes = await registerPost(
      new NextRequest('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'partner',
          email: partnerEmail,
          password: DEMO_PASSWORD,
          fullName: 'Gérant Brouillon',
          establishmentName: `Bistrot Brouillon ${Date.now()}`,
          establishmentType: 'restaurant',
          city: 'Dakar',
        }),
      })
    );
    expect(registerRes.status).toBe(201);
    const regJson = (await registerRes.json()) as {
      user: { id: string };
      activeMembership: { establishmentId: string; establishmentSlug: string };
    };
    createdUserIds.push(regJson.user.id);
    createdEstablishmentIds.push(regJson.activeMembership.establishmentId);

    // Sans connexion -> 404 sur menu public & QR
    currentCookieToken = undefined;
    const draftPublicMenu = await publicMenuGet(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${regJson.activeMembership.establishmentSlug}/menu`
      ),
      { params: Promise.resolve({ slug: regJson.activeMembership.establishmentSlug }) }
    );
    expect(draftPublicMenu.status).toBe(404);

    const draftPublicQr = await publicMenuQrGet(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${regJson.activeMembership.establishmentSlug}/menu/qr`
      ),
      { params: Promise.resolve({ slug: regJson.activeMembership.establishmentSlug }) }
    );
    expect(draftPublicQr.status).toBe(404);

    // Propriétaire authentifié -> peut prévisualiser son QR
    currentCookieToken = registerRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    const ownerDraftQr = await publicMenuQrGet(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${regJson.activeMembership.establishmentSlug}/menu/qr`
      ),
      { params: Promise.resolve({ slug: regJson.activeMembership.establishmentSlug }) }
    );
    expect(ownerDraftQr.status).toBe(200);
    await logoutCurrent();
  });
});

