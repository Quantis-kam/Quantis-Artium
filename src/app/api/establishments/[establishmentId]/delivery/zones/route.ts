import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createDeliveryZone,
  listEstablishmentDeliveryZones,
} from '@/db/repositories/delivery';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { createDeliveryZoneSchema } from '@/lib/delivery/schemas';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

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
      'delivery:read'
    );

    const zones = await listEstablishmentDeliveryZones(establishmentId);
    return NextResponse.json({ zones }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = createDeliveryZoneSchema.parse(rawBody);
    const zone = await createDeliveryZone(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ zone }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

