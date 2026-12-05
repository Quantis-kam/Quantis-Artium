import crypto from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb, getDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { apiKeys, establishments, subscriptions } from '@/db/schema';
import { runSeed, SEED_DEMO_PUBLIC_API_KEY, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { getPlanEntitlements, SAAS_PLANS } from '@/lib/platform/plans';
import {
  createApiKeySchema,
  updateBrandingSchema,
} from '@/lib/platform/schemas';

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
import { DELETE as revokeApiKeyRoute } from '@/app/api/establishments/[establishmentId]/api-keys/[keyId]/route';
import { POST as createApiKeyRoute } from '@/app/api/establishments/[establishmentId]/api-keys/route';
import {
  GET as getPlatformRoute,
  PATCH as patchPlatformRoute,
} from '@/app/api/establishments/[establishmentId]/platform/route';
import { GET as publicV1CatalogRoute } from '@/app/api/v1/catalog/route';
import { GET as publicV1EstablishmentRoute } from '@/app/api/v1/establishment/route';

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

describe('Phase 6 Module 6.3 — API publique développeurs, Marque blanche & Abonnements SaaS', () => {
  const createdKeyIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await logoutCurrent();
    const { db } = getAdminDb();

    if (createdKeyIds.length > 0) {
      await db.delete(apiKeys).where(inArray(apiKeys.id, createdKeyIds));
    }

    // Restaure l'état de démonstration initial pour l'Escale de la Lagune
    await db
      .update(establishments)
      .set({
        plan: 'pro',
        brandingJson: {
          primaryColor: '#1B2D2A',
          accentColor: '#C97B4B',
          tagline: 'Saveurs lagunaires et convivialité',
        },
      })
      .where(eq(establishments.id, SEED_IDS.establishments.escale));

    await db
      .update(subscriptions)
      .set({
        plan: 'pro',
        billingCycle: 'monthly',
        status: 'active',
        monthlyPriceMinor: 59000,
        whiteLabelEnabled: false,
        publicApiEnabled: false,
        cancelAtPeriodEnd: false,
      })
      .where(eq(subscriptions.establishmentId, SEED_IDS.establishments.escale));

    await closeDbConnections();
  });

  it('valide la grille SaaS et les schémas marque blanche / clés API', () => {
    expect(SAAS_PLANS.essentiel.whiteLabelEnabled).toBe(false);
    expect(SAAS_PLANS.pro.publicApiEnabled).toBe(false);
    expect(getPlanEntitlements('premium_3d').whiteLabelEnabled).toBe(true);
    expect(getPlanEntitlements('groupe').maxApiKeys).toBe(25);

    expect(
      updateBrandingSchema.safeParse({
        primaryColor: '#14181F',
        accentColor: '#B88A44',
        tagline: 'Excellence lagunaire',
        customDomain: 'visite.monhotel.ci',
        supportEmail: 'vip@monhotel.ci',
        hideQuantisBranding: true,
      }).success
    ).toBe(true);

    expect(
      updateBrandingSchema.safeParse({
        primaryColor: 'red',
        accentColor: '#B88A44',
        customDomain: 'https://visite.monhotel.ci',
        supportEmail: 'vip@monhotel.ci',
        hideQuantisBranding: false,
      }).success
    ).toBe(false);

    expect(
      createApiKeySchema.safeParse({
        name: 'Intégration Site Web',
        scopes: [],
      }).success
    ).toBe(false);
  });

  it('applique RLS fail-closed et isole strictement api_keys et subscriptions entre locataires', async () => {
    const anonDb = getDb();
    expect((await anonDb.select().from(apiKeys)).length).toBe(0);
    expect((await anonDb.select().from(subscriptions)).length).toBe(0);

    const escaleData = await withEstablishmentContext(
      SEED_IDS.establishments.escale,
      async (tx) => {
        const subs = await tx.select().from(subscriptions);
        const keys = await tx.select().from(apiKeys);
        return { subs, keys };
      }
    );

    expect(escaleData.subs).toHaveLength(1);
    expect(escaleData.subs[0]?.establishmentId).toBe(
      SEED_IDS.establishments.escale
    );
    expect(escaleData.keys.every((k) => k.establishmentId === SEED_IDS.establishments.escale)).toBe(
      true
    );
  });

  it('stocke la clé de démonstration uniquement en SHA-256 et répond sur /api/v1/*', async () => {
    const { db } = getAdminDb();
    const [seededKey] = await db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.id, SEED_IDS.apiKeys.palmierDemoPublic));

    expect(seededKey).toBeDefined();
    expect(seededKey?.keyHash).not.toBe(SEED_DEMO_PUBLIC_API_KEY);
    expect(seededKey?.keyHash).toBe(
      crypto
        .createHash('sha256')
        .update(SEED_DEMO_PUBLIC_API_KEY)
        .digest('hex')
    );

    const resEst = await publicV1EstablishmentRoute(
      new NextRequest('http://localhost:3000/api/v1/establishment', {
        headers: {
          Authorization: `Bearer ${SEED_DEMO_PUBLIC_API_KEY}`,
        },
      })
    );
    expect(resEst.status).toBe(200);
    const estBody = (await resEst.json()) as {
      data: {
        establishment: { id: string; slug: string };
        stats: { publishedToursCount: number; publishedSpaces3dCount: number };
      };
    };
    expect(estBody.data.establishment.id).toBe(SEED_IDS.establishments.palmier);
    expect(estBody.data.stats.publishedToursCount).toBeGreaterThanOrEqual(1);
    expect(estBody.data.stats.publishedSpaces3dCount).toBeGreaterThanOrEqual(1);

    const resCatalog = await publicV1CatalogRoute(
      new NextRequest('http://localhost:3000/api/v1/catalog', {
        headers: {
          Authorization: `Bearer ${SEED_DEMO_PUBLIC_API_KEY}`,
        },
      })
    );
    expect(resCatalog.status).toBe(200);
    const catBody = (await resCatalog.json()) as {
      data: {
        establishment: { id: string };
        tours: Array<{ slug: string }>;
        spaces3d: Array<{ slug: string }>;
        menu: { categories: Array<{ items: unknown[] }> };
        resources: unknown[];
      };
    };
    expect(catBody.data.establishment.id).toBe(SEED_IDS.establishments.palmier);
    expect(catBody.data.tours.length).toBeGreaterThanOrEqual(1);
    expect(catBody.data.spaces3d.length).toBeGreaterThanOrEqual(1);
    expect(catBody.data.menu.categories.length).toBeGreaterThanOrEqual(1);
    expect(catBody.data.resources.length).toBeGreaterThanOrEqual(1);
  });

  it('applique RBAC strict entre propriétaire, gérant, employé et autre locataire', async () => {
    await logoutCurrent();

    const unauthRes = await getPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/platform`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(unauthRes.status).toBe(401);

    // Employé (staff) refusé partout sur plateforme
    await loginAs('nadia.bamba@palmierdor.example');
    const staffGet = await getPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/platform`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(staffGet.status).toBe(403);

    // Gérant (manager) : lit plateforme et édite branding, mais ne peut ni changer de forfait ni créer de clé API
    await loginAs('karim.diallo@palmierdor.example');
    const managerGet = await getPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/platform`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(managerGet.status).toBe(200);

    const managerBillingPatch = await patchPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/platform`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'change_subscription',
            payload: { plan: 'groupe', billingCycle: 'monthly' },
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(managerBillingPatch.status).toBe(403);

    const managerKeyPost = await createApiKeyRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/api-keys`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Clé refusée gérant',
            scopes: ['catalog:read'],
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(managerKeyPost.status).toBe(403);

    // Propriétaire autre établissement refusé (403)
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossTenantRes = await getPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/platform`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(crossTenantRes.status).toBe(403);
  });

  it('gère passage libre-service de plan, gating marque blanche et cycle complet clé API v1', async () => {
    await loginAs('moussa.ndiaye@escalelagune.example');
    const escaleId = SEED_IDS.establishments.escale;

    // 1. Sur plan Pro initial : marque blanche avancée et création clé API bloquées (403)
    const blockedBrandingRes = await patchPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/platform`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_branding',
            payload: {
              primaryColor: '#1B2D2A',
              accentColor: '#C97B4B',
              tagline: 'Escale marque blanche',
              customDomain: '3d.escale-lagune.sn',
              supportEmail: 'vip@escalelagune.example',
              hideQuantisBranding: true,
            },
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: escaleId }) }
    );
    expect(blockedBrandingRes.status).toBe(403);

    const blockedKeyRes = await createApiKeyRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/api-keys`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Clé bloquée sous Pro',
            scopes: ['catalog:read'],
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: escaleId }) }
    );
    expect(blockedKeyRes.status).toBe(403);

    // 2. Passage libre-service vers Groupe (facturation annuelle)
    const upgradeRes = await patchPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/platform`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'change_subscription',
            payload: {
              plan: 'groupe',
              billingCycle: 'annual',
              billingEmail: 'factures@escalelagune.example',
            },
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: escaleId }) }
    );
    expect(upgradeRes.status).toBe(200);
    const upgradeJson = (await upgradeRes.json()) as {
      overview: {
        subscription: {
          plan: string;
          billingCycle: string;
          effectivePeriodPriceMinor: number;
          whiteLabelEnabled: boolean;
          publicApiEnabled: boolean;
        };
      };
    };
    expect(upgradeJson.overview.subscription.plan).toBe('groupe');
    expect(upgradeJson.overview.subscription.billingCycle).toBe('annual');
    expect(upgradeJson.overview.subscription.effectivePeriodPriceMinor).toBe(
      SAAS_PLANS.groupe.annualPriceMinor
    );
    expect(upgradeJson.overview.subscription.whiteLabelEnabled).toBe(true);
    expect(upgradeJson.overview.subscription.publicApiEnabled).toBe(true);

    // 3. Marque blanche avancée désormais autorisée
    const okBrandingRes = await patchPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/platform`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_branding',
            payload: {
              primaryColor: '#102030',
              accentColor: '#D9B26F',
              tagline: 'Lagune Groupe Edition',
              customDomain: '3d.escale-lagune.sn',
              supportEmail: 'vip@escalelagune.example',
              hideQuantisBranding: true,
            },
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: escaleId }) }
    );
    expect(okBrandingRes.status).toBe(200);

    // 4. Création d'une clé API limitée à ['catalog:read'] (sans 'spatial:read')
    const key1Res = await createApiKeyRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/api-keys`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Menu Web Externe',
            scopes: ['catalog:read'],
            expiresInDays: 30,
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: escaleId }) }
    );
    expect(key1Res.status).toBe(201);
    const key1Json = (await key1Res.json()) as {
      apiKey: { id: string; keyPrefix: string };
      plainTextKey: string;
    };
    createdKeyIds.push(key1Json.apiKey.id);
    expect(key1Json.plainTextKey.startsWith('qa_live_')).toBe(true);

    // 5. Appel /api/v1/establishment et /api/v1/catalog avec clé limitée
    const unauthV1 = await publicV1EstablishmentRoute(
      new NextRequest('http://localhost:3000/api/v1/establishment')
    );
    expect(unauthV1.status).toBe(401);

    const v1EstRes = await publicV1EstablishmentRoute(
      new NextRequest('http://localhost:3000/api/v1/establishment', {
        headers: { Authorization: `Bearer ${key1Json.plainTextKey}` },
      })
    );
    expect(v1EstRes.status).toBe(200);
    const v1EstBody = (await v1EstRes.json()) as {
      data: {
        establishment: {
          id: string;
          branding: { customDomain: string | null; hideQuantisBranding: boolean };
        };
      };
    };
    expect(v1EstBody.data.establishment.id).toBe(escaleId);
    expect(v1EstBody.data.establishment.branding.customDomain).toBe(
      '3d.escale-lagune.sn'
    );
    expect(v1EstBody.data.establishment.branding.hideQuantisBranding).toBe(
      true
    );

    const v1CatNoSpatial = await publicV1CatalogRoute(
      new NextRequest('http://localhost:3000/api/v1/catalog', {
        headers: { Authorization: `Bearer ${key1Json.plainTextKey}` },
      })
    );
    expect(v1CatNoSpatial.status).toBe(200);
    const cat1Body = (await v1CatNoSpatial.json()) as {
      data: {
        establishment: { id: string };
        tours: unknown[];
        spaces3d: unknown[];
        menu: { categories: unknown[] };
      };
    };
    expect(cat1Body.data.establishment.id).toBe(escaleId);
    expect(cat1Body.data.menu.categories.length).toBeGreaterThanOrEqual(1);
    expect(cat1Body.data.tours).toHaveLength(0);
    expect(cat1Body.data.spaces3d).toHaveLength(0);

    // 6. Création d'une 2e clé avec ['catalog:read', 'spatial:read']
    const key2Res = await createApiKeyRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/api-keys`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Vitrine 3D Complète',
            scopes: ['catalog:read', 'spatial:read'],
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: escaleId }) }
    );
    expect(key2Res.status).toBe(201);
    const key2Json = (await key2Res.json()) as {
      apiKey: { id: string };
      plainTextKey: string;
    };
    createdKeyIds.push(key2Json.apiKey.id);

    const v1CatSpatial = await publicV1CatalogRoute(
      new NextRequest('http://localhost:3000/api/v1/catalog', {
        headers: { Authorization: `Bearer ${key2Json.plainTextKey}` },
      })
    );
    expect(v1CatSpatial.status).toBe(200);
    const cat2Body = (await v1CatSpatial.json()) as {
      data: { tours: unknown[]; spaces3d: unknown[] };
    };
    expect(cat2Body.data.tours.length).toBeGreaterThanOrEqual(1);
    expect(cat2Body.data.spaces3d.length).toBeGreaterThanOrEqual(1);

    // 7. Révocation immédiate de clé 1 -> 401 instantané sur /api/v1/*
    const revokeRes = await revokeApiKeyRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/api-keys/${key1Json.apiKey.id}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: escaleId,
          keyId: key1Json.apiKey.id,
        }),
      }
    );
    expect(revokeRes.status).toBe(200);
    const revokeJson = (await revokeRes.json()) as {
      apiKey: { isActive: boolean; revokedAt: string | null };
    };
    expect(revokeJson.apiKey.isActive).toBe(false);
    expect(revokeJson.apiKey.revokedAt).not.toBeNull();

    const revokedV1Call = await publicV1EstablishmentRoute(
      new NextRequest('http://localhost:3000/api/v1/establishment', {
        headers: { Authorization: `Bearer ${key1Json.plainTextKey}` },
      })
    );
    expect(revokedV1Call.status).toBe(401);

    // 8. Rétrogradation vers Pro -> coupe la marque blanche et bloque la clé 2 avec 403
    const downgradeRes = await patchPlatformRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${escaleId}/platform`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'change_subscription',
            payload: { plan: 'pro', billingCycle: 'monthly' },
          }),
        }
      ),
      { params: Promise.resolve({ establishmentId: escaleId }) }
    );
    expect(downgradeRes.status).toBe(200);
    const downgradeJson = (await downgradeRes.json()) as {
      overview: {
        branding: { hideQuantisBranding: boolean; customDomain: string | null };
        subscription: { publicApiEnabled: boolean };
      };
    };
    expect(downgradeJson.overview.branding.hideQuantisBranding).toBe(false);
    expect(downgradeJson.overview.branding.customDomain).toBeNull();
    expect(downgradeJson.overview.subscription.publicApiEnabled).toBe(false);

    const downgradedV1Call = await publicV1CatalogRoute(
      new NextRequest('http://localhost:3000/api/v1/catalog', {
        headers: { Authorization: `Bearer ${key2Json.plainTextKey}` },
      })
    );
    expect(downgradedV1Call.status).toBe(403);
  });
});

