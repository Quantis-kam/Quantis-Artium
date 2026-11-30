import { NextRequest, NextResponse } from 'next/server';
import {
  createPublicReviewBySlug,
  getPublicReviewsSummaryBySlug,
} from '@/db/repositories/reviews';
import { parseJsonBody } from '@/lib/auth/http';
import { getServerSession } from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import { createPublicReviewSchema } from '@/lib/reviews/schemas';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const summary = await getPublicReviewsSummaryBySlug(slug);
    if (!summary) {
      throw new AppError(
        404,
        'NOT_FOUND',
        'Établissement introuvable ou non publié.'
      );
    }
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const session = await getServerSession();
    const rawBody = await parseJsonBody(request);
    const input = createPublicReviewSchema.parse(rawBody);

    const result = await createPublicReviewBySlug(
      slug,
      input,
      session?.user.id
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

