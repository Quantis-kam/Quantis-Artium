import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createSceneHotspot,
  listSceneHotspots,
} from '@/db/repositories/tours';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createHotspotSchema } from '@/lib/tours/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  tourId: z.string().uuid('Identifiant visite invalide.'),
  sceneId: z.string().uuid('Identifiant scène invalide.'),
});

export async function GET(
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
      'tours:read_draft'
    );

    const hotspots = await listSceneHotspots(establishmentId, tourId, sceneId);
    return NextResponse.json({ hotspots }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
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
    const input = createHotspotSchema.parse(rawBody);

    const hotspot = await createSceneHotspot(
      establishmentId,
      tourId,
      sceneId,
      session.user.id,
      input
    );

    return NextResponse.json({ hotspot }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

