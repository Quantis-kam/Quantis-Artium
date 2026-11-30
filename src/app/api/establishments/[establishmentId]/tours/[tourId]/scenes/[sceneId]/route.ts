import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  deleteEstablishmentScene,
  updateEstablishmentScene,
} from '@/db/repositories/tours';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateSceneSchema } from '@/lib/tours/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  tourId: z.string().uuid('Identifiant visite invalide.'),
  sceneId: z.string().uuid('Identifiant scène invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: {
    params: Promise<{
      establishmentId: string;
      tourId: string;
      sceneId: string;
    }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId, sceneId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateSceneSchema.parse(rawBody);

    const scene = await updateEstablishmentScene(
      establishmentId,
      tourId,
      sceneId,
      session.user.id,
      input
    );

    return NextResponse.json({ scene }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: {
    params: Promise<{
      establishmentId: string;
      tourId: string;
      sceneId: string;
    }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId, sceneId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:write'
    );

    await deleteEstablishmentScene(
      establishmentId,
      tourId,
      sceneId,
      session.user.id
    );

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

