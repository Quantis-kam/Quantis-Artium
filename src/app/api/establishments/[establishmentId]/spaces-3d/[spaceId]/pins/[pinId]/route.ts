import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { deleteSpatialPin, updateSpatialPin } from '@/db/repositories/spatial';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateSpatialPinSchema } from '@/lib/spatial/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  spaceId: z.string().uuid("Identifiant d'espace 3D invalide."),
  pinId: z.string().uuid('Identifiant du repère 3D invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: {
    params: Promise<{
      establishmentId: string;
      spaceId: string;
      pinId: string;
    }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, spaceId, pinId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateSpatialPinSchema.parse(rawBody);

    const pin = await updateSpatialPin(
      establishmentId,
      session.user.id,
      spaceId,
      pinId,
      input
    );

    return NextResponse.json({ pin }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: {
    params: Promise<{
      establishmentId: string;
      spaceId: string;
      pinId: string;
    }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, spaceId, pinId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:write'
    );

    await deleteSpatialPin(establishmentId, session.user.id, spaceId, pinId);
    return NextResponse.json({ deleted: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

