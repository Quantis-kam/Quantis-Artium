import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createEstablishmentReservation,
  listEstablishmentReservations,
} from '@/db/repositories/reservations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import {
  createBackofficeReservationSchema,
  reservationStatusSchema,
  resourceKindSchema,
} from '@/lib/reservations/schemas';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

const querySchema = z.object({
  status: reservationStatusSchema.optional(),
  kind: resourceKindSchema.optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'reservations:read'
    );

    const filters = querySchema.parse({
      status: request.nextUrl.searchParams.get('status') ?? undefined,
      kind: request.nextUrl.searchParams.get('kind') ?? undefined,
    });

    const reservations = await listEstablishmentReservations(
      establishmentId,
      filters
    );
    return NextResponse.json({ reservations }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'reservations:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = createBackofficeReservationSchema.parse(rawBody);
    const reservation = await createEstablishmentReservation(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ reservation }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

