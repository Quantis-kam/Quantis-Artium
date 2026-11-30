import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { updateEstablishmentReservation } from '@/db/repositories/reservations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateReservationSchema } from '@/lib/reservations/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  reservationId: z.string().uuid('Identifiant de réservation invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; reservationId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, reservationId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'reservations:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateReservationSchema.parse(rawBody);
    const reservation = await updateEstablishmentReservation(
      establishmentId,
      session.user.id,
      reservationId,
      input
    );

    return NextResponse.json({ reservation }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

