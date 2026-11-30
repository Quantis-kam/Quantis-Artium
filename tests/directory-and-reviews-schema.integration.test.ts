import crypto from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as publicEstablishmentsGet } from '@/app/api/public/establishments/route';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { closeDbConnections, getAdminDb, getDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { establishments, reviews } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { publicDirectoryQuerySchema } from '@/lib/directory/schemas';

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

describe('Phase 3 Module 3.1 — Avis clients (RLS) & Annuaire grand public', () => {
  const createdReviewIds: string[] = [];
  const createdEstablishmentIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    const { db: adminDb } = getAdminDb();
    if (createdReviewIds.length > 0) {
      await adminDb
        .delete(reviews)
        .where(inArray(reviews.id, createdReviewIds));
    }
    if (createdEstablishmentIds.length > 0) {
      await adminDb
        .delete(establishments)
        .where(inArray(establishments.id, createdEstablishmentIds));
    }
    await closeDbConnections();
  });

  it('valide les filtres de recherche annuaire avec Zod', () => {
    const ok = publicDirectoryQuerySchema.parse({
      q: '  palmier ',
      city: 'Abidjan',
      type: 'hotel_restaurant',
      priceTier: 'prestige',
      minPrice: '2000',
      maxPrice: '150000',
      minRating: '4.5',
      sort: 'price_asc',
    });
    expect(ok.q).toBe('palmier');
    expect(ok.minPrice).toBe(2000);
    expect(ok.maxPrice).toBe(150000);
    expect(ok.minRating).toBe(4.5);

    const defaulted = publicDirectoryQuerySchema.parse({});
    expect(defaulted.sort).toBe('rating');

    expect(() =>
      publicDirectoryQuerySchema.parse({
        minPrice: '50000',
        maxPrice: '1000',
      })
    ).toThrow(/inférieur ou égal/);

    expect(() =>
      publicDirectoryQuerySchema.parse({ minRating: '6' })
    ).toThrow();
  });

  it('active ENABLE + FORCE ROW LEVEL SECURITY sur public.reviews et bloque sans contexte', async () => {
    const db = getDb();
    const rlsCheck = await db.execute<{
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      sql`SELECT c.relrowsecurity, c.relforcerowsecurity
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public'
            AND c.relname = 'reviews'`
    );
    expect(rlsCheck[0]).toEqual({
      relrowsecurity: true,
      relforcerowsecurity: true,
    });

    const unscoped = await db.select().from(reviews);
    expect(unscoped).toHaveLength(0);
  });

  it('applique la contrainte de note (1..5), l’isolation tenant et masque les avis non publiés', async () => {
    // 1. Contrainte CHECK 1..5
    let checkCode: string | undefined;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(reviews).values({
            establishmentId: SEED_IDS.establishments.palmier,
            authorName: 'Note invalide',
            rating: 6,
            comment: 'Ne doit pas passer',
            visitContext: 'stay',
          });
        }
      );
    } catch (error) {
      checkCode = getPgErrorCode(error);
    }
    expect(checkCode).toBe('23514');

    // 2. Rejet écriture cross-tenant (RLS 42501)
    let rlsCode: string | undefined;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(reviews).values({
            establishmentId: SEED_IDS.establishments.escale,
            authorName: 'Cross Tenant',
            rating: 5,
            comment: 'Tentative inter-locataires',
            visitContext: 'dining',
          });
        }
      );
    } catch (error) {
      rlsCode = getPgErrorCode(error);
    }
    expect(rlsCode).toBe('42501');

    // 3. Avis non publié visible dans le contexte tenant, masqué en lecture publique
    const hiddenId = crypto.randomUUID();
    createdReviewIds.push(hiddenId);

    await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => {
        await tx.insert(reviews).values({
          id: hiddenId,
          establishmentId: SEED_IDS.establishments.palmier,
          authorName: 'Client Modéré',
          rating: 1,
          comment: 'Avis masqué en attente de modération',
          visitContext: 'dining',
          isPublished: false,
        });
      }
    );

    const tenantRows = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => tx.select({ id: reviews.id }).from(reviews)
    );
    expect(tenantRows.some((r) => r.id === hiddenId)).toBe(true);

    const publicRows = await withPublicReadContext(async (tx) =>
      tx.select({ id: reviews.id }).from(reviews)
    );
    expect(publicRows.some((r) => r.id === hiddenId)).toBe(false);
    expect(publicRows).toHaveLength(3);
  });

  it('filtre, trie et agrège les établissements actifs sur GET /api/public/establishments sans fuite de brouillons', async () => {
    // Créer un établissement brouillon avec avis publié pour prouver zéro fuite
    const draftId = crypto.randomUUID();
    const draftReviewId = crypto.randomUUID();
    createdEstablishmentIds.push(draftId);
    createdReviewIds.push(draftReviewId);

    const { db: adminDb } = getAdminDb();
    await adminDb.insert(establishments).values({
      id: draftId,
      slug: `draft-secret-${draftId.slice(0, 8)}`,
      name: 'Palace Secret Brouillon',
      type: 'hotel',
      plan: 'pro',
      status: 'draft',
      city: 'Bouaké',
      country: 'CI',
    });

    await adminDb.insert(reviews).values({
      id: draftReviewId,
      establishmentId: draftId,
      authorName: 'Test Brouillon',
      rating: 5,
      comment: 'Ne doit jamais apparaître publiquement',
      visitContext: 'stay',
      isPublished: true,
    });

    // 1. Liste par défaut (tri rating : Escale 5.0 avant Palmier 4.5)
    const defaultRes = await publicEstablishmentsGet(
      new NextRequest('http://localhost:3000/api/public/establishments')
    );
    expect(defaultRes.status).toBe(200);
    const defaultData = (await defaultRes.json()) as {
      establishments: Array<{
        id: string;
        name: string;
        city: string;
        averageRating: number | null;
        reviewsCount: number;
        minPriceMinor: number | null;
        maxPriceMinor: number | null;
        coverImageUrl: string | null;
        primaryTour: { qrCodeSlug: string; scenesCount: number } | null;
        priceTier: string | null;
      }>;
      availableCities: string[];
      totalActiveCount: number;
    };

    expect(defaultData.totalActiveCount).toBe(2);
    expect(defaultData.availableCities).toEqual(['Abidjan', 'Dakar']);
    expect(defaultData.establishments.map((e) => e.id)).toEqual([
      SEED_IDS.establishments.escale,
      SEED_IDS.establishments.palmier,
    ]);
    expect(
      defaultData.establishments.some((e) => e.id === draftId)
    ).toBe(false);

    const escaleCard = defaultData.establishments[0]!;
    const palmierCard = defaultData.establishments[1]!;

    expect(escaleCard.averageRating).toBe(5);
    expect(escaleCard.reviewsCount).toBe(1);
    expect(escaleCard.minPriceMinor).toBe(6500);
    expect(escaleCard.maxPriceMinor).toBe(11000);
    expect(escaleCard.priceTier).toBe('mid');
    expect(escaleCard.coverImageUrl).toMatch(/^\/api\/media\//);

    expect(palmierCard.averageRating).toBe(4.5);
    expect(palmierCard.reviewsCount).toBe(2);
    expect(palmierCard.minPriceMinor).toBe(2500);
    expect(palmierCard.maxPriceMinor).toBe(145000);
    expect(palmierCard.priceTier).toBe('prestige');
    expect(palmierCard.primaryTour?.scenesCount).toBe(2);

    // 2. Filtre par ville
    const abidjanRes = await publicEstablishmentsGet(
      new NextRequest(
        'http://localhost:3000/api/public/establishments?city=Abidjan'
      )
    );
    const abidjanData = (await abidjanRes.json()) as {
      establishments: Array<{ id: string }>;
      totalActiveCount: number;
    };
    expect(abidjanData.totalActiveCount).toBe(2);
    expect(abidjanData.establishments.map((e) => e.id)).toEqual([
      SEED_IDS.establishments.palmier,
    ]);

    // 3. Recherche insensible aux accents ('hotel' -> "Hôtel Le Palmier d'Or")
    const qRes = await publicEstablishmentsGet(
      new NextRequest('http://localhost:3000/api/public/establishments?q=hotel')
    );
    const qData = (await qRes.json()) as {
      establishments: Array<{ id: string }>;
    };
    expect(qData.establishments.map((e) => e.id)).toEqual([
      SEED_IDS.establishments.palmier,
    ]);

    // 4. Filtre gamme tarifaire ('mid') et fourchette exacte (minPrice/maxPrice)
    const midRes = await publicEstablishmentsGet(
      new NextRequest(
        'http://localhost:3000/api/public/establishments?priceTier=mid'
      )
    );
    const midData = (await midRes.json()) as {
      establishments: Array<{ id: string }>;
    };
    expect(midData.establishments.map((e) => e.id)).toEqual([
      SEED_IDS.establishments.escale,
    ]);

    const prestigeSuiteRes = await publicEstablishmentsGet(
      new NextRequest(
        'http://localhost:3000/api/public/establishments?minPrice=100000'
      )
    );
    const prestigeSuiteData = (await prestigeSuiteRes.json()) as {
      establishments: Array<{ id: string }>;
    };
    expect(prestigeSuiteData.establishments.map((e) => e.id)).toEqual([
      SEED_IDS.establishments.palmier,
    ]);

    // 5. Tri tarifs croissants (Palmier d'Or dès 2 500 FCFA avant Escale dès 6 500 FCFA)
    const priceAscRes = await publicEstablishmentsGet(
      new NextRequest(
        'http://localhost:3000/api/public/establishments?sort=price_asc'
      )
    );
    const priceAscData = (await priceAscRes.json()) as {
      establishments: Array<{ id: string }>;
    };
    expect(priceAscData.establishments.map((e) => e.id)).toEqual([
      SEED_IDS.establishments.palmier,
      SEED_IDS.establishments.escale,
    ]);

    // 6. Filtre note min 4.8 -> seul L'Escale Lagune (5.0)
    const ratingRes = await publicEstablishmentsGet(
      new NextRequest(
        'http://localhost:3000/api/public/establishments?minRating=4.8'
      )
    );
    const ratingData = (await ratingRes.json()) as {
      establishments: Array<{ id: string }>;
    };
    expect(ratingData.establishments.map((e) => e.id)).toEqual([
      SEED_IDS.establishments.escale,
    ]);

    // 7. Paramètres invalides -> 400
    const badRes = await publicEstablishmentsGet(
      new NextRequest(
        'http://localhost:3000/api/public/establishments?minPrice=50000&maxPrice=1000'
      )
    );
    expect(badRes.status).toBe(400);
  });
});
