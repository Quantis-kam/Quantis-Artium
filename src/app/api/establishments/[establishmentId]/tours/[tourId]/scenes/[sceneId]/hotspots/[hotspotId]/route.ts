import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  deleteSceneHotspot,
  updateSceneHotspot,
} from '@/db/repositories/tours';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateHotspotSchema } from '@/lib/tours/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  tourId: z.string().uuid('Identifiant visite invalide.'),
  sceneId: z.string().uuid('Identifiant scène invalide.'),
  hotspotId: z.string().uuid('Identifiant point cliquable invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: {
    params: Promise<{
      establishmentId: string;
      tourId: string;
      sceneId: string;
      hotspotId: string;
    }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId, sceneId, hotspotId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:write'
    );

    const rawBody = await parseJsonBody(request);
    const patch = updateHotspotSchema.parse(rawBody);

    const hotspot = await updateSceneHotspot(
      establishmentId,
      tourId,
      sceneId,
      hotspotId,
      session.user.id,
      patch
    );

    return NextResponse.json({ hotspot }, { status: 200 });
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
      hotspotId: string;
    }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId, sceneId, hotspotId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:write'
    );

    await deleteSceneHotspot(
      establishmentId,
      tourId,
      sceneId,
      hotspotId,
      session.user.id
    );

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

