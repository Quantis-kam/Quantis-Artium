import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createEstablishmentTour,
  listEstablishmentTours,
} from '@/db/repositories/tours';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createTourSchema } from '@/lib/tours/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:read_draft'
    );

    const tours = await listEstablishmentTours(establishmentId);
    return NextResponse.json({ tours }, { status: 200 });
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
      'tours:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = createTourSchema.parse(rawBody);

    const tour = await createEstablishmentTour(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ tour }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

