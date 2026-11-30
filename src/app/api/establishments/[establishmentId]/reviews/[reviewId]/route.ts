import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { moderateEstablishmentReview } from '@/db/repositories/reviews';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { moderateReviewSchema } from '@/lib/reviews/schemas';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  reviewId: z.string().uuid("Identifiant d'avis invalide."),
});

export async function PATCH(
  request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; reviewId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, reviewId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'reviews:moderate'
    );

    const rawBody = await parseJsonBody(request);
    const input = moderateReviewSchema.parse(rawBody);

    const review = await moderateEstablishmentReview(
      establishmentId,
      session.user.id,
      reviewId,
      input
    );

    return NextResponse.json({ review }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

