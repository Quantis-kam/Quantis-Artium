import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyPublicOrderTrackingAccess } from '@/db/repositories/orders';
import { buildProofPhotoResponse } from '@/lib/delivery/proof-response';
import { AppError, handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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
      throw new AppError(404, 'NOT_FOUND', 'Preuve de livraison introuvable.');
    }

    const access = await verifyPublicOrderTrackingAccess(slug, orderId, token);
    if (!access) {
      throw new AppError(404, 'NOT_FOUND', 'Preuve de livraison introuvable.');
    }

    return await buildProofPhotoResponse(access.proofPhotoKey);
  } catch (error) {
    return handleApiError(error);
  }
}

