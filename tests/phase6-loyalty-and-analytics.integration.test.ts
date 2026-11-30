import { eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb, getDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { computeLoyaltyTier } from '@/db/repositories/loyalty';
import { loyaltyAccounts, loyaltyTransactions } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  analyticsRangeSchema,
  createLoyaltyAccountSchema,
  createLoyaltyTransactionSchema,
} from '@/lib/growth/schemas';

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
import { GET as analyticsRoute } from '@/app/api/establishments/[establishmentId]/analytics/route';
import { POST as createLoyaltyTxRoute } from '@/app/api/establishments/[establishmentId]/loyalty/[accountId]/transactions/route';
import {
  GET as listLoyaltyRoute,
  POST as createLoyaltyAccountRoute,
} from '@/app/api/establishments/[establishmentId]/loyalty/route';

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

describe('Phase 6 Module 6.2 — Fidélité clients (RLS/RBAC) & Statistiques KPI', () => {
  const createdAccountIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await logoutCurrent();
    if (createdAccountIds.length > 0) {
      const { db } = getAdminDb();
      await db
        .delete(loyaltyAccounts)
        .where(inArray(loyaltyAccounts.id, createdAccountIds));
    }
    await closeDbConnections();
  });

  it('calcule correctement les paliers VIP et valide les schémas fidélité / statistiques', () => {
    expect(computeLoyaltyTier(0)).toBe('bronze');
    expect(computeLoyaltyTier(499)).toBe('bronze');
    expect(computeLoyaltyTier(500)).toBe('argent');
    expect(computeLoyaltyTier(1500)).toBe('or');
    expect(computeLoyaltyTier(4000)).toBe('platine');

    const acc = createLoyaltyAccountSchema.parse({
      customerName: 'Aïcha Sylla',
      customerPhone: '+225 07 11 22 33 44',
      initialPoints: 250,
    });
    expect(acc.initialPoints).toBe(250);

    const tx = createLoyaltyTransactionSchema.parse({
      txType: 'earn',
      points: 300,
      reason: 'Dîner terrasse',
    });
    expect(tx.txType).toBe('earn');

    expect(() =>
      createLoyaltyTransactionSchema.parse({
        txType: 'earn',
        points: 0,
        reason: 'Invalide',
      })
    ).toThrow();

    expect(analyticsRangeSchema.parse(undefined)).toBe('30d');
    expect(analyticsRangeSchema.parse('7d')).toBe('7d');
    expect(analyticsRangeSchema.parse('90d')).toBe('90d');
  });

  it('applique RLS (fail-closed) et clés étrangères composites sur loyalty_accounts et loyalty_transactions', async () => {
    const db = getDb();
    const [uAcc, uTx] = await Promise.all([
      db.select().from(loyaltyAccounts),
      db.select().from(loyaltyTransactions),
    ]);
    expect(uAcc).toHaveLength(0);
    expect(uTx).toHaveLength(0);

    const palmierAccounts = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => tx.select().from(loyaltyAccounts)
    );
    expect(
      palmierAccounts.some(
        (a) => a.id === SEED_IDS.loyaltyAccounts.palmierClaireVip
      )
    ).toBe(true);
    expect(
      palmierAccounts.some(
        (a) => a.id === SEED_IDS.loyaltyAccounts.escaleAwaSilver
      )
    ).toBe(false);

    // Tentative de référence cross-tenant à orderId d'un autre établissement bloquée par FK composite (23503)
    let fkCode: string | undefined;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(loyaltyTransactions).values({
            establishmentId: SEED_IDS.establishments.palmier,
            accountId: SEED_IDS.loyaltyAccounts.palmierClaireVip,
            orderId: SEED_IDS.orders.escaleDineInConfirmed,
            txType: 'earn',
            pointsDelta: 50,
            balanceAfter: 1730,
            reason: 'Faux lien commande',
          });
        }
      );
    } catch (error) {
      fkCode = getPgErrorCode(error);
    }
    expect(fkCode).toBe('23503');
  });

  it('gère les comptes fidélité, échanges sécurisés, statistiques KPI et droits RBAC', async () => {
    const palmierId = SEED_IDS.establishments.palmier;

    // 1. Staff Palmier : lit fidélité -> 200, ne peut pas créditer -> 403, ne lit pas les stats -> 403
    await loginAs('nadia.bamba@palmierdor.example');
    const staffLoyaltyRes = await listLoyaltyRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/loyalty`),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(staffLoyaltyRes.status).toBe(200);

    const staffEnrollRes = await createLoyaltyAccountRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/loyalty`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Interdit',
          customerPhone: '+225 00 00 00 00',
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(staffEnrollRes.status).toBe(403);

    const staffAnalyticsRes = await analyticsRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/analytics`),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(staffAnalyticsRes.status).toBe(403);

    // 2. Manager Palmier : inscrit un membre, crédite pour monter Bronze -> Or, échange, bloque dépassement solde (409)
    await loginAs('karim.diallo@palmierdor.example');
    const enrollRes = await createLoyaltyAccountRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/loyalty`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Mariam Test VIP',
          customerPhone: '+225 07 99 88 77 66',
          initialPoints: 200,
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(enrollRes.status).toBe(201);
    const enrolled = (await enrollRes.json()) as {
      account: { id: string; tier: string; pointsBalance: number };
    };
    const accountId = enrolled.account.id;
    createdAccountIds.push(accountId);
    expect(enrolled.account.tier).toBe('bronze');

    // Doublon numéro bloqué (409)
    const dupRes = await createLoyaltyAccountRoute(
      new NextRequest(`http://localhost:3000/api/establishments/${palmierId}/loyalty`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Doublon',
          customerPhone: '+225 07 99 88 77 66',
        }),
      }),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(dupRes.status).toBe(409);

    // Crédit +1400 pts -> cumulative 1600 -> passe automatiquement au palier 'or' !
    const earnRes = await createLoyaltyTxRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/loyalty/${accountId}/transactions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            txType: 'earn',
            points: 1400,
            reason: 'Séjour weekend suite',
            orderId: SEED_IDS.orders.palmierDineInConfirmed,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, accountId }) }
    );
    expect(earnRes.status).toBe(201);
    const earned = (await earnRes.json()) as {
      account: { tier: string; pointsBalance: number; lifetimePoints: number };
    };
    expect(earned.account.pointsBalance).toBe(1600);
    expect(earned.account.lifetimePoints).toBe(1600);
    expect(earned.account.tier).toBe('or');

    // Échange de 500 pts -> reste 1100 pts, lifetimePoints & palier 'or' préservés !
    const redeemRes = await createLoyaltyTxRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/loyalty/${accountId}/transactions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            txType: 'redeem',
            points: 500,
            reason: 'Dîner offert',
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, accountId }) }
    );
    expect(redeemRes.status).toBe(201);
    const redeemed = (await redeemRes.json()) as {
      account: { tier: string; pointsBalance: number; lifetimePoints: number };
    };
    expect(redeemed.account.pointsBalance).toBe(1100);
    expect(redeemed.account.lifetimePoints).toBe(1600);
    expect(redeemed.account.tier).toBe('or');

    // Dépense supérieure au solde -> 409
    const overRedeemRes = await createLoyaltyTxRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/loyalty/${accountId}/transactions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            txType: 'redeem',
            points: 5000,
            reason: 'Solde insuffisant',
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: palmierId, accountId }) }
    );
    expect(overRedeemRes.status).toBe(409);

    // 3. Tableau de bord statistiques / KPI (30j et 7j)
    const analyticsRes = await analyticsRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/analytics?range=30d`
      ),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(analyticsRes.status).toBe(200);
    const analyticsBody = (await analyticsRes.json()) as {
      analytics: {
        range: string;
        summary: {
          grossRevenueMinor: number;
          ordersCount: number;
          reservationsCount: number;
          loyaltyAccountsCount: number;
        };
        dailySeries: Array<{ dateKey: string }>;
        byServiceMode: Array<{ mode: string }>;
        topMenuItems: Array<{ name: string; quantity: number }>;
      };
    };
    expect(analyticsBody.analytics.range).toBe('30d');
    expect(analyticsBody.analytics.dailySeries).toHaveLength(30);
    expect(analyticsBody.analytics.summary.loyaltyAccountsCount).toBeGreaterThanOrEqual(
      3
    );
    expect(analyticsBody.analytics.summary.ordersCount).toBeGreaterThanOrEqual(2);
    expect(analyticsBody.analytics.summary.grossRevenueMinor).toBeGreaterThan(0);
    expect(analyticsBody.analytics.topMenuItems.length).toBeGreaterThan(0);

    // Vérifier aussi plage 7d
    const analytics7dRes = await analyticsRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${palmierId}/analytics?range=7d`
      ),
      { params: Promise.resolve({ establishmentId: palmierId }) }
    );
    expect(analytics7dRes.status).toBe(200);
    const body7d = (await analytics7dRes.json()) as {
      analytics: { dailySeries: Array<{ dateKey: string }> };
    };
    expect(body7d.analytics.dailySeries).toHaveLength(7);

    // Suppression explicite du compte créé pour vérifier nettoyage
    await getAdminDb()
      .db.delete(loyaltyAccounts)
      .where(eq(loyaltyAccounts.id, accountId));
  });
});

