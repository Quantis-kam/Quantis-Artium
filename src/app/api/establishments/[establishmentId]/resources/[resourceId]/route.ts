import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  deleteEstablishmentResource,
  updateEstablishmentResource,
} from '@/db/repositories/reservations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateResourceSchema } from '@/lib/reservations/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  resourceId: z.string().uuid('Identifiant de ressource invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; resourceId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, resourceId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'reservations:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateResourceSchema.parse(rawBody);
    const resource = await updateEstablishmentResource(
      establishmentId,
      session.user.id,
      resourceId,
      input
    );

    return NextResponse.json({ resource }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; resourceId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, resourceId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'reservations:manage'
    );

    const result = await deleteEstablishmentResource(
      establishmentId,
      session.user.id,
      resourceId
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

