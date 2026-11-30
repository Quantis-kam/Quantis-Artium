import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  deleteImmersiveSpace,
  getEstablishmentImmersiveSpaceById,
  updateImmersiveSpace,
} from '@/db/repositories/spatial';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateImmersiveSpaceSchema } from '@/lib/spatial/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  spaceId: z.string().uuid("Identifiant d'espace 3D invalide."),
});

export async function GET(
  _request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; spaceId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, spaceId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:read'
    );

    const data = await getEstablishmentImmersiveSpaceById(
      establishmentId,
      spaceId
    );
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; spaceId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, spaceId } = paramsSchema.parse(
      await context.params
    );
    const membership = assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateImmersiveSpaceSchema.parse(rawBody);
    if (input.isPublished !== undefined) {
      assertSessionEstablishmentPermission(
        session,
        establishmentId,
        'spatial:publish'
      );
    }

    const space = await updateImmersiveSpace(
      establishmentId,
      session.user.id,
      membership.role,
      spaceId,
      input
    );

    return NextResponse.json({ space }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; spaceId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, spaceId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:write'
    );

    await deleteImmersiveSpace(establishmentId, session.user.id, spaceId);
    return NextResponse.json({ deleted: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

