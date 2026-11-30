import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getPublicOrderByTrackingToken } from '@/db/repositories/orders';
import { AppError, handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  orderId: z.string().uuid('Identifiant de commande invalide.'),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string; orderId: string }> }
): Promise<NextResponse> {
  try {
    const { slug, orderId } = paramsSchema.parse(await context.params);
    const token = request.nextUrl.searchParams.get('token')?.trim() ?? '';
    if (!token) {
      throw new AppError(404, 'NOT_FOUND', 'Commande introuvable.');
    }

    const order = await getPublicOrderByTrackingToken(slug, orderId, token);
    if (!order) {
      throw new AppError(404, 'NOT_FOUND', 'Commande introuvable.');
    }

    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

