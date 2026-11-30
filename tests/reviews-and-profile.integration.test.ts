import crypto from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { getPublicEstablishmentProfileBySlug } from '@/db/repositories/directory';
import { establishments, reviews } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  createPublicReviewSchema,
  moderateReviewSchema,
} from '@/lib/reviews/schemas';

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
import { PATCH as moderateReviewPatch } from '@/app/api/establishments/[establishmentId]/reviews/[reviewId]/route';
import { GET as listWorkspaceReviewsGet } from '@/app/api/establishments/[establishmentId]/reviews/route';
import {
  GET as publicReviewsGet,
  POST as publicReviewsPost,
} from '@/app/api/public/establishments/[slug]/reviews/route';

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

describe('Phase 3 Module 3.2 — Fiche établissement unifiée, dépôt et modération d’avis', () => {
  const createdReviewIds: string[] = [];
  const createdEstablishmentIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await logoutCurrent();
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

  it('valide les entrées Zod de dépôt et modération d’avis', () => {
    const validCreate = createPublicReviewSchema.parse({
      authorName: '  Awa Ndiaye  ',
      rating: 5,
      visitContext: 'tour',
      comment: 'Visite 360° fidèle à la réalité et accueil très chaleureux.',
    });
    expect(validCreate.authorName).toBe('Awa Ndiaye');
    expect(validCreate.visitContext).toBe('tour');

    expect(() =>
      createPublicReviewSchema.parse({
        authorName: 'A',
        rating: 6,
        comment: 'Trop court',
      })
    ).toThrow();

    const validMod = moderateReviewSchema.parse({
      ownerReply: '  Merci pour votre visite !  ',
    });
    expect(validMod.ownerReply).toBe('Merci pour votre visite !');

    expect(() => moderateReviewSchema.parse({})).toThrow();
  });

  it('assemble la fiche unifiée active sans exposer de brouillons', async () => {
    const profile = await getPublicEstablishmentProfileBySlug(
      'hotel-le-palmier-dor'
    );
    expect(profile).not.toBeNull();
    expect(profile!.establishment.id).toBe(SEED_IDS.establishments.palmier);
    expect(profile!.primaryTour?.scenes.length).toBe(2);
    expect(profile!.menu?.items.length).toBeGreaterThan(0);
    expect(profile!.bookingResources.length).toBeGreaterThan(0);
    expect(profile!.reviewsSummary.reviewsCount).toBe(2);
    expect(profile!.reviewsSummary.averageRating).toBe(4.5);
    expect(profile!.minPriceMinor).toBe(2500);
    expect(profile!.maxPriceMinor).toBe(145000);

    // Un établissement brouillon ne doit pas apparaître sur /etablissements/[slug]
    const draftId = crypto.randomUUID();
    const draftSlug = `draft-fiche-${draftId.slice(0, 8)}`;
    createdEstablishmentIds.push(draftId);

    const { db: adminDb } = getAdminDb();
    await adminDb.insert(establishments).values({
      id: draftId,
      slug: draftSlug,
      name: 'Hôtel Brouillon Confidentiel',
      type: 'hotel',
      plan: 'essentiel',
      status: 'draft',
      city: 'Abidjan',
      country: 'CI',
    });

    const draftProfile = await getPublicEstablishmentProfileBySlug(draftSlug);
    expect(draftProfile).toBeNull();
  });

  it('gère le cycle complet : dépôt public, RBAC back-office, réponse gérant et masquage', async () => {
    // 1. Dépôt public anonyme sur un lieu actif
    const createRes = await publicReviewsPost(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/reviews',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            authorName: 'Sébastien B.',
            rating: 3,
            visitContext: 'tour',
            comment:
              'Très belle visite virtuelle de la suite, attente un peu longue au bar.',
          }),
        }
      ),
      { params: Promise.resolve({ slug: 'hotel-le-palmier-dor' }) }
    );

    expect(createRes.status).toBe(201);
    const createdPayload = (await createRes.json()) as {
      review: { id: string; rating: number; authorName: string };
      summary: { reviewsCount: number; averageRating: number | null };
    };
    createdReviewIds.push(createdPayload.review.id);

    expect(createdPayload.review.authorName).toBe('Sébastien B.');
    expect(createdPayload.summary.reviewsCount).toBe(3);
    expect(createdPayload.summary.averageRating).toBe(4);

    // Vérifier rejet sur établissement inexistant
    const missingRes = await publicReviewsPost(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/inconnu-999/reviews',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            authorName: 'Client Test',
            rating: 5,
            visitContext: 'dining',
            comment: 'Ne doit pas passer pour un slug inexistant.',
          }),
        }
      ),
      { params: Promise.resolve({ slug: 'inconnu-999' }) }
    );
    expect(missingRes.status).toBe(404);

    // 2. Sans session -> 401 sur la route back-office
    await logoutCurrent();
    const unauthRes = await listWorkspaceReviewsGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reviews`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(unauthRes.status).toBe(401);

    // 3. Isolation inter-locataires : gérant/propriétaire Escale -> 403 sur Palmier
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossTenantRes = await listWorkspaceReviewsGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reviews`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(crossTenantRes.status).toBe(403);

    // 4. Personnel Palmier (staff) peut consulter (200) mais ne peut pas modérer (403)
    await loginAs('nadia.bamba@palmierdor.example');
    const staffReadRes = await listWorkspaceReviewsGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reviews`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    expect(staffReadRes.status).toBe(200);

    const staffModRes = await moderateReviewPatch(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reviews/${createdPayload.review.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPublished: false }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          reviewId: createdPayload.review.id,
        }),
      }
    );
    expect(staffModRes.status).toBe(403);

    // 5. Gérant Palmier répond publiquement à l'avis -> 200
    await loginAs('karim.diallo@palmierdor.example');
    const replyRes = await moderateReviewPatch(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reviews/${createdPayload.review.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ownerReply:
              'Merci pour votre retour Sébastien, nous avons renforcé le service au bar.',
          }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          reviewId: createdPayload.review.id,
        }),
      }
    );
    expect(replyRes.status).toBe(200);

    // Réponse visible publiquement
    const pubAfterReplyRes = await publicReviewsGet(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/reviews'
      ),
      { params: Promise.resolve({ slug: 'hotel-le-palmier-dor' }) }
    );
    expect(pubAfterReplyRes.status).toBe(200);
    const pubAfterReply = (await pubAfterReplyRes.json()) as {
      reviews: Array<{ id: string; ownerReply: string | null }>;
      reviewsCount: number;
    };
    expect(pubAfterReply.reviewsCount).toBe(3);
    const matched = pubAfterReply.reviews.find(
      (r) => r.id === createdPayload.review.id
    );
    expect(matched?.ownerReply).toContain('renforcé le service');

    // 6. Propriétaire masque l'avis -> 200, masqué sur la route publique mais conservé en back-office
    await loginAs('aminata.kone@palmierdor.example');
    const hideRes = await moderateReviewPatch(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reviews/${createdPayload.review.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPublished: false }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          reviewId: createdPayload.review.id,
        }),
      }
    );
    expect(hideRes.status).toBe(200);

    const pubAfterHideRes = await publicReviewsGet(
      new NextRequest(
        'http://localhost:3000/api/public/establishments/hotel-le-palmier-dor/reviews'
      ),
      { params: Promise.resolve({ slug: 'hotel-le-palmier-dor' }) }
    );
    const pubAfterHide = (await pubAfterHideRes.json()) as {
      reviews: Array<{ id: string }>;
      reviewsCount: number;
      averageRating: number | null;
    };
    expect(pubAfterHide.reviewsCount).toBe(2);
    expect(pubAfterHide.averageRating).toBe(4.5);
    expect(
      pubAfterHide.reviews.some((r) => r.id === createdPayload.review.id)
    ).toBe(false);

    // Back-office voit toujours l'avis masqué dans stats.hiddenCount
    const ownerListRes = await listWorkspaceReviewsGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/reviews`
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
        }),
      }
    );
    const ownerList = (await ownerListRes.json()) as {
      stats: { totalCount: number; publishedCount: number; hiddenCount: number };
    };
    expect(ownerList.stats.totalCount).toBe(3);
    expect(ownerList.stats.publishedCount).toBe(2);
    expect(ownerList.stats.hiddenCount).toBe(1);

    // Vérifier que la ligne existe bien en base via adminDb
    const { db: adminDb } = getAdminDb();
    const dbRow = await adminDb
      .select({ isPublished: reviews.isPublished })
      .from(reviews)
      .where(eq(reviews.id, createdPayload.review.id))
      .limit(1);
    expect(dbRow[0]?.isPublished).toBe(false);
  });
});

