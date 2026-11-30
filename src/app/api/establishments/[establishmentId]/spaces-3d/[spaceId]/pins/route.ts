import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createSpatialPin } from '@/db/repositories/spatial';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createSpatialPinSchema } from '@/lib/spatial/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  spaceId: z.string().uuid("Identifiant d'espace 3D invalide."),
});

export async function POST(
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
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = createSpatialPinSchema.parse(rawBody);

    const pin = await createSpatialPin(
      establishmentId,
      session.user.id,
      spaceId,
      input
    );

    return NextResponse.json({ pin }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

