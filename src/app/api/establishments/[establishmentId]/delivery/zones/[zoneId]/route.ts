import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  deleteDeliveryZone,
  updateDeliveryZone,
} from '@/db/repositories/delivery';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { updateDeliveryZoneSchema } from '@/lib/delivery/schemas';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  zoneId: z.string().uuid('Identifiant de zone invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; zoneId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, zoneId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateDeliveryZoneSchema.parse(rawBody);
    const zone = await updateDeliveryZone(
      establishmentId,
      session.user.id,
      zoneId,
      input
    );

    return NextResponse.json({ zone }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; zoneId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, zoneId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:manage'
    );

    const result = await deleteDeliveryZone(
      establishmentId,
      session.user.id,
      zoneId
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

