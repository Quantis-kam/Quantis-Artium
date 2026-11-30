import { eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb, getDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import {
  cashRegisterSessions,
  inventoryItems,
  inventoryMovements,
  staffShifts,
} from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  closeCashSessionSchema,
  createInventoryItemSchema,
  createInventoryMovementSchema,
  createStaffShiftSchema,
  openCashSessionSchema,
} from '@/lib/operations/schemas';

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
import { POST as closeCashRoute } from '@/app/api/establishments/[establishmentId]/cashier/[sessionId]/close/route';
import {
  GET as getCashierRoute,
  POST as openCashRoute,
} from '@/app/api/establishments/[establishmentId]/cashier/route';
import { POST as recordMovementRoute } from '@/app/api/establishments/[establishmentId]/inventory/[itemId]/movements/route';
import { PATCH as patchInventoryItemRoute } from '@/app/api/establishments/[establishmentId]/inventory/[itemId]/route';
import {
  GET as listInventoryRoute,
  POST as createInventoryItemRoute,
} from '@/app/api/establishments/[establishmentId]/inventory/route';
import {
  GET as listShiftsRoute,
  POST as createShiftRoute,
} from '@/app/api/establishments/[establishmentId]/shifts/route';
import {
  DELETE as deleteShiftRoute,
  PATCH as patchShiftRoute,
} from '@/app/api/establishments/[establishmentId]/shifts/[shiftId]/route';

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

describe('Phase 6 Module 6.1 — Stocks, Caisse & Planning personnel (RLS, RBAC & API)', () => {
  const createdItemIds: string[] = [];
  const createdCashIds: string[] = [];
  const createdShiftIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await logoutCurrent();
    const { db } = getAdminDb();
    if (createdShiftIds.length > 0) {
      await db.delete(staffShifts).where(inArray(staffShifts.id, createdShiftIds));
    }
    if (createdItemIds.length > 0) {
      await db
        .delete(inventoryItems)
        .where(inArray(inventoryItems.id, createdItemIds));
    }
    if (createdCashIds.length > 0) {
      await db
        .delete(cashRegisterSessions)
        .where(inArray(cashRegisterSessions.id, createdCashIds));
    }
    await closeDbConnections();
  });

  it('valide les schémas Zod des stocks, caisses et plannings', () => {
    const item = createInventoryItemSchema.parse({
      sku: 'PAL-CAFE-99',
      name: 'Café torréfié Côte d’Ivoire',
      unit: 'kg',
      currentQty: '12.5',
      reorderThreshold: '4',
      unitCostMinor: 4500,
    });
    expect(item.currentQty).toBe(12.5);

    const mvt = createInventoryMovementSchema.parse({
      movementType: 'restock',
      quantity: 5,
    });
    expect(mvt.movementType).toBe('restock');

    expect(() =>
      createInventoryMovementSchema.parse({
        movementType: 'adjustment',
        quantity: 0,
      })
    ).toThrow();

    const openCash = openCashSessionSchema.parse({
      registerName: 'Caisse Lounge',
      openingFloatMinor: 25000,
    });
    expect(openCash.openingFloatMinor).toBe(25000);

    const closeCash = closeCashSessionSchema.parse({
      countedCashMinor: 80000,
    });
    expect(closeCash.countedCashMinor).toBe(80000);

    expect(() =>
      createStaffShiftSchema.parse({
        staffUserId: SEED_IDS.users.palmierStaff,
        station: 'salle',
        roleLabel: 'Service',
        startsAt: '2026-12-01T18:00:00.000Z',
        endsAt: '2026-12-01T14:00:00.000Z',
      })
    ).toThrow(/postérieure/);
  });

  it('applique RLS fail-closed et contraintes composites sur les 4 tables opérationnelles', async () => {
    const db = getDb();
    const [uItems, uMvts, uCash, uShifts] = await Promise.all([
      db.select().from(inventoryItems),
      db.select().from(inventoryMovements),
      db.select().from(cashRegisterSessions),
      db.select().from(staffShifts),
    ]);
    expect(uItems).toHaveLength(0);
    expect(uMvts).toHaveLength(0);
    expect(uCash).toHaveLength(0);
    expect(uShifts).toHaveLength(0);

    const palmierItems = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => tx.select().from(inventoryItems)
    );
    expect(
      palmierItems.some((i) => i.id === SEED_IDS.inventoryItems.palmierAttieke)
    ).toBe(true);
    expect(
      palmierItems.some((i) => i.id === SEED_IDS.inventoryItems.escaleDorade)
    ).toBe(false);

    // Tentative d'insertion cross-tenant bloquée par RLS (42501)
    let rlsCode: string | undefined;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(inventoryItems).values({
            establishmentId: SEED_IDS.establishments.escale,
            sku: 'HACK-01',
            name: 'Intrusion Stock',
          });
        }
      );
    } catch (error) {
      rlsCode = getPgErrorCode(error);
    }
    expect(rlsCode).toBe('42501');

    // Tentative de planification d'un non-membre bloquée par FK composite (23503)
    let fkCode: string | undefined;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(staffShifts).values({
            establishmentId: SEED_IDS.establishments.palmier,
            staffUserId: SEED_IDS.users.escaleOwner,
            station: 'salle',
            roleLabel: 'Service illégal',
            startsAt: new Date('2026-12-01T08:00:00.000Z'),
            endsAt: new Date('2026-12-01T16:00:00.000Z'),
          });
        }
      );
    } catch (error) {
      fkCode = getPgErrorCode(error);
    }
    expect(fkCode).toBe('23503');
  });

  it('gère les stocks, mouvements atomiques, caisse (unicité ouverte + clôture) et planning avec RBAC', async () => {
    const palmierId = SEED_IDS.establishments.palmier;

    // 1. Non authentifié refusé
    const unauthRes = await listInventoryRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/inventory`),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(unauthRes.status).toBe(401);

    // 2. Staff Palmier : lecture autorisée, écriture/gestion refusée (403)
    await loginAs('nadia.bamba@palmierdor.example');
    const staffInvGet = await listInventoryRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/inventory`),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(staffInvGet.status).toBe(200);

    const staffCashGet = await getCashierRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/cashier`),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(staffCashGet.status).toBe(200);

    const staffShiftsGet = await listShiftsRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/shifts`),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(staffShiftsGet.status).toBe(200);

    const staffCreateInv = await createInventoryItemRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/inventory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku: 'DENIED-01', name: 'Refusé' }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(staffCreateInv.status).toBe(403);

    // 3. Manager Palmier : cycle complet Stocks + Caisse + Planning
    await loginAs('karim.diallo@palmierdor.example');

    // A) Stocks & mouvements
    const createInvRes = await createInventoryItemRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/inventory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku: 'TEST-HUI-01',
          name: 'Huile végétale test',
          category: 'cuisine',
          unit: 'l',
          currentQty: 10,
          reorderThreshold: 5,
          unitCostMinor: 1500,
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(createInvRes.status).toBe(201);
    const createdItem = (await createInvRes.json()) as {
      item: { id: string; currentQty: number };
    };
    const itemId = createdItem.item.id;
    createdItemIds.push(itemId);
    expect(createdItem.item.currentQty).toBe(10);

    const restockRes = await recordMovementRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/inventory/${itemId}/movements`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            movementType: 'restock',
            quantity: 5,
            notes: 'Approvisionnement test',
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, itemId }) }
    );
    expect(restockRes.status).toBe(201);
    const restocked = (await restockRes.json()) as {
      item: { currentQty: number };
    };
    expect(restocked.item.currentQty).toBe(15);

    // Interdiction stock négatif -> 409
    const overdrawRes = await recordMovementRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/inventory/${itemId}/movements`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            movementType: 'waste',
            quantity: 99,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, itemId }) }
    );
    expect(overdrawRes.status).toBe(409);

    const patchInvRes = await patchInventoryItemRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/inventory/${itemId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reorderThreshold: 20 }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, itemId }) }
    );
    expect(patchInvRes.status).toBe(200);
    const patchedInv = (await patchInvRes.json()) as {
      item: { isLowStock: boolean };
    };
    expect(patchedInv.item.isLowStock).toBe(true);

    // B) Caisse : impossible d'ouvrir une 2e caisse ouverte tant que SEED open session existe
    const duplicateOpenRes = await openCashRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/cashier`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registerName: 'Caisse doublon',
          openingFloatMinor: 10000,
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(duplicateOpenRes.status).toBe(409);

    // Fermer la session ouverte existante, ouvrir une nouvelle session de test et la fermer, puis ré-ouvrir une session propre
    const closeSeededRes = await closeCashRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/cashier/${SEED_IDS.cashSessions.palmierOpenToday}/close`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ countedCashMinor: 50000 }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: palmierId,
          sessionId: SEED_IDS.cashSessions.palmierOpenToday,
        }),
      }
    );
    expect(closeSeededRes.status).toBe(200);

    const openNewCashRes = await openCashRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/cashier`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registerName: 'Caisse Test VIP',
          openingFloatMinor: 40000,
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(openNewCashRes.status).toBe(201);
    const openedBody = (await openNewCashRes.json()) as {
      session: { id: string };
    };
    createdCashIds.push(openedBody.session.id);

    const closeNewCashRes = await closeCashRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/cashier/${openedBody.session.id}/close`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            countedCashMinor: 42000,
            notes: 'Test écart +2000',
          }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: palmierId,
          sessionId: openedBody.session.id,
        }),
      }
    );
    expect(closeNewCashRes.status).toBe(200);
    const closedBody = (await closeNewCashRes.json()) as {
      session: { status: string; varianceMinor: number; expectedCashMinor: number };
    };
    expect(closedBody.session.status).toBe('closed');
    expect(closedBody.session.varianceMinor).toBe(
      42000 - closedBody.session.expectedCashMinor
    );

    // Remettre la session de caisse seedée en 'open' pour ne pas perturber l'état démo
    await getAdminDb()
      .db.update(cashRegisterSessions)
      .set({ status: 'open', closedByUserId: null, closedAt: null, countedCashMinor: null, varianceMinor: 0 })
      .where(eq(cashRegisterSessions.id, SEED_IDS.cashSessions.palmierOpenToday));

    // C) Planning équipe : création, blocage chevauchement (409), mise à jour statut et suppression
    const createShiftRes = await createShiftRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/shifts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffUserId: SEED_IDS.users.palmierStaff,
          station: 'accueil',
          roleLabel: 'Accueil soirée test',
          startsAt: '2027-01-15T18:00:00.000Z',
          endsAt: '2027-01-15T23:00:00.000Z',
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(createShiftRes.status).toBe(201);
    const createdShift = (await createShiftRes.json()) as {
      shift: { id: string };
    };
    const shiftId = createdShift.shift.id;
    createdShiftIds.push(shiftId);

    const overlapRes = await createShiftRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/shifts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffUserId: SEED_IDS.users.palmierStaff,
          station: 'salle',
          roleLabel: 'Doublon interdit',
          startsAt: '2027-01-15T20:00:00.000Z',
          endsAt: '2027-01-15T22:00:00.000Z',
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(overlapRes.status).toBe(409);

    const patchShiftRes = await patchShiftRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/shifts/${shiftId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'confirmed' }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, shiftId }) }
    );
    expect(patchShiftRes.status).toBe(200);

    const delShiftRes = await deleteShiftRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/shifts/${shiftId}`,
        { method: 'DELETE' }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, shiftId }) }
    );
    expect(delShiftRes.status).toBe(200);
  });
});

