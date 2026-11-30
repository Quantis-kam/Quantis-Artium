import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  changeEstablishmentSubscription,
  getEstablishmentPlatformOverview,
  updateWhiteLabelBranding,
} from '@/db/repositories/platform';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { platformPatchSchema } from '@/lib/platform/schemas';
import { serializePlatformOverview } from '@/lib/platform/serialize';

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
      'api_keys:read'
    );

    const overview = await getEstablishmentPlatformOverview(establishmentId);
    return NextResponse.json(
      { overview: serializePlatformOverview(overview) },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    // Vérifie d'abord l'appartenance et le droit d'administration de base avant de parser.
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'establishment:update'
    );

    const body: unknown = await request.json();
    const parsed = platformPatchSchema.parse(body);

    if (parsed.action === 'change_subscription') {
      assertSessionEstablishmentPermission(
        session,
        establishmentId,
        'establishment:billing'
      );
      await changeEstablishmentSubscription(
        establishmentId,
        session.user.id,
        parsed.payload
      );
    } else {
      await updateWhiteLabelBranding(
        establishmentId,
        session.user.id,
        parsed.payload
      );
    }

    const overview = await getEstablishmentPlatformOverview(establishmentId);
    return NextResponse.json(
      { overview: serializePlatformOverview(overview) },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

