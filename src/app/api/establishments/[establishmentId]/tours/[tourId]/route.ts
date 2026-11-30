import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  deleteEstablishmentTour,
  getEstablishmentTourWithScenes,
  updateEstablishmentTour,
} from '@/db/repositories/tours';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateTourSchema } from '@/lib/tours/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  tourId: z.string().uuid('Identifiant visite invalide.'),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; tourId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:read_draft'
    );

    const data = await getEstablishmentTourWithScenes(establishmentId, tourId);
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; tourId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId } = paramsSchema.parse(
      await context.params
    );
    const membership = assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateTourSchema.parse(rawBody);

    if (input.isPublished !== undefined) {
      assertSessionEstablishmentPermission(
        session,
        establishmentId,
        'tours:publish'
      );
    }

    const tour = await updateEstablishmentTour(
      establishmentId,
      tourId,
      session.user.id,
      membership.role,
      input
    );

    return NextResponse.json({ tour }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; tourId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:delete'
    );

    await deleteEstablishmentTour(establishmentId, tourId, session.user.id);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
