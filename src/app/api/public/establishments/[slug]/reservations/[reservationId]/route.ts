import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getPublicReservationByTrackingToken } from '@/db/repositories/reservations';
import { AppError, handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  reservationId: z.string().uuid('Identifiant de réservation invalide.'),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string; reservationId: string }> }
): Promise<NextResponse> {
  try {
    const { slug, reservationId } = paramsSchema.parse(await context.params);
    const token = request.nextUrl.searchParams.get('token')?.trim() ?? '';
    if (!token) {
      throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
    }

    const reservation = await getPublicReservationByTrackingToken(
      slug,
      reservationId,
      token
    );
    if (!reservation) {
      throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
    }

    return NextResponse.json({ reservation }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

