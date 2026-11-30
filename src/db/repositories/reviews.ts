import { and, desc, eq } from 'drizzle-orm';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { auditLogs, establishments, reviews } from '@/db/schema';
import type { ReviewContext } from '@/db/schema/enums';
import { AppError } from '@/lib/errors';
import type {
  CreatePublicReviewInput,
  ModerateReviewInput,
} from '@/lib/reviews/schemas';

export interface PublicReviewView {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  visitContext: ReviewContext;
  ownerReply: string | null;
  ownerRepliedAt: Date | null;
  createdAt: Date;
}

export interface WorkspaceReviewView extends PublicReviewView {
  establishmentId: string;
  authorUserId: string | null;
  isPublished: boolean;
  updatedAt: Date;
}

export type RatingDistribution = Record<1 | 2 | 3 | 4 | 5, number>;

export interface PublicReviewsSummary {
  reviews: PublicReviewView[];
  averageRating: number | null;
  reviewsCount: number;
  ratingDistribution: RatingDistribution;
}

export interface WorkspaceReviewsStats {
  totalCount: number;
  publishedCount: number;
  hiddenCount: number;
  averageRating: number | null;
  pendingReplyCount: number;
}

function mapReviewRow(row: typeof reviews.$inferSelect): WorkspaceReviewView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    authorUserId: row.authorUserId,
    authorName: row.authorName,
    rating: row.rating,
    comment: row.comment,
    visitContext: row.visitContext,
    isPublished: row.isPublished,
    ownerReply: row.ownerReply,
    ownerRepliedAt: row.ownerRepliedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toPublicReviewView(row: typeof reviews.$inferSelect): PublicReviewView {
  return {
    id: row.id,
    authorName: row.authorName,
    rating: row.rating,
    comment: row.comment,
    visitContext: row.visitContext,
    ownerReply: row.ownerReply,
    ownerRepliedAt: row.ownerRepliedAt,
    createdAt: row.createdAt,
  };
}

export function buildPublicReviewsSummary(
  rows: Array<typeof reviews.$inferSelect>
): PublicReviewsSummary {
  const distribution: RatingDistribution = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  let sum = 0;
  for (const row of rows) {
    sum += row.rating;
    const clamped = Math.min(5, Math.max(1, row.rating)) as 1 | 2 | 3 | 4 | 5;
    distribution[clamped] += 1;
  }

  const count = rows.length;
  const averageRating = count > 0 ? Math.round((sum / count) * 10) / 10 : null;

  return {
    reviews: rows.map(toPublicReviewView),
    averageRating,
    reviewsCount: count,
    ratingDistribution: distribution,
  };
}

async function resolveActiveEstablishmentBySlug(
  slug: string
): Promise<{ id: string; slug: string; name: string } | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    return null;
  }

  return withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
      })
      .from(establishments)
      .where(
        and(
          eq(establishments.slug, cleanSlug),
          eq(establishments.status, 'active')
        )
      )
      .limit(1);

    return rows[0] ?? null;
  });
}

export async function listPublicReviewsByEstablishmentId(
  establishmentId: string
): Promise<PublicReviewsSummary> {
  return withPublicReadContext(async (tx) => {
    const rows = await tx
      .select()
      .from(reviews)
      .where(
        and(
          eq(reviews.establishmentId, establishmentId),
          eq(reviews.isPublished, true)
        )
      )
      .orderBy(desc(reviews.createdAt));

    return buildPublicReviewsSummary(rows);
  });
}

export async function getPublicReviewsSummaryBySlug(
  slug: string
): Promise<PublicReviewsSummary | null> {
  const est = await resolveActiveEstablishmentBySlug(slug);
  if (!est) {
    return null;
  }
  return listPublicReviewsByEstablishmentId(est.id);
}

export async function createPublicReviewBySlug(
  slug: string,
  input: CreatePublicReviewInput,
  authorUserId?: string
): Promise<{ review: PublicReviewView; summary: PublicReviewsSummary }> {
  const est = await resolveActiveEstablishmentBySlug(slug);
  if (!est) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Établissement introuvable ou non publié.'
    );
  }

  return withEstablishmentContext(
    est.id,
    async (tx) => {
      const [inserted] = await tx
        .insert(reviews)
        .values({
          establishmentId: est.id,
          authorUserId: authorUserId ?? null,
          authorName: input.authorName,
          rating: input.rating,
          comment: input.comment,
          visitContext: input.visitContext,
          isPublished: true,
        })
        .returning();

      if (!inserted) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          "Impossible d'enregistrer votre avis."
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId: est.id,
        actorUserId: authorUserId ?? null,
        action: 'review.created',
        targetType: 'review',
        targetId: inserted.id,
        metadataJson: {
          rating: inserted.rating,
          visitContext: inserted.visitContext,
        },
      });

      const publishedRows = await tx
        .select()
        .from(reviews)
        .where(
          and(
            eq(reviews.establishmentId, est.id),
            eq(reviews.isPublished, true)
          )
        )
        .orderBy(desc(reviews.createdAt));

      return {
        review: toPublicReviewView(inserted),
        summary: buildPublicReviewsSummary(publishedRows),
      };
    },
    authorUserId ? { userId: authorUserId } : undefined
  );
}

export async function listEstablishmentReviews(
  establishmentId: string
): Promise<{
  reviews: WorkspaceReviewView[];
  stats: WorkspaceReviewsStats;
}> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select()
      .from(reviews)
      .where(eq(reviews.establishmentId, establishmentId))
      .orderBy(desc(reviews.createdAt));

    const publishedRows = rows.filter((r) => r.isPublished);
    const publishedSum = publishedRows.reduce((acc, r) => acc + r.rating, 0);

    return {
      reviews: rows.map(mapReviewRow),
      stats: {
        totalCount: rows.length,
        publishedCount: publishedRows.length,
        hiddenCount: rows.length - publishedRows.length,
        averageRating:
          publishedRows.length > 0
            ? Math.round((publishedSum / publishedRows.length) * 10) / 10
            : null,
        pendingReplyCount: publishedRows.filter((r) => !r.ownerReply).length,
      },
    };
  });
}

export async function countEstablishmentReviewsSummary(
  establishmentId: string
): Promise<{ publishedCount: number; pendingReplyCount: number }> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select({
        isPublished: reviews.isPublished,
        ownerReply: reviews.ownerReply,
      })
      .from(reviews)
      .where(eq(reviews.establishmentId, establishmentId));

    const published = rows.filter((r) => r.isPublished);
    return {
      publishedCount: published.length,
      pendingReplyCount: published.filter((r) => !r.ownerReply).length,
    };
  });
}

export async function moderateEstablishmentReview(
  establishmentId: string,
  actorUserId: string,
  reviewId: string,
  input: ModerateReviewInput
): Promise<WorkspaceReviewView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(reviews)
        .where(
          and(
            eq(reviews.id, reviewId),
            eq(reviews.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Avis client introuvable.');
      }

      const updateValues: Partial<typeof reviews.$inferInsert> = {};

      if (input.isPublished !== undefined) {
        updateValues.isPublished = input.isPublished;
      }

      if (input.ownerReply !== undefined) {
        updateValues.ownerReply = input.ownerReply;
        updateValues.ownerRepliedAt = input.ownerReply ? new Date() : null;
      }

      const [updated] = await tx
        .update(reviews)
        .set(updateValues)
        .where(
          and(
            eq(reviews.id, reviewId),
            eq(reviews.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Avis client introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'review.moderated',
        targetType: 'review',
        targetId: updated.id,
        metadataJson: {
          isPublished: updated.isPublished,
          hasReply: Boolean(updated.ownerReply),
        },
      });

      return mapReviewRow(updated);
    },
    { userId: actorUserId }
  );
}

