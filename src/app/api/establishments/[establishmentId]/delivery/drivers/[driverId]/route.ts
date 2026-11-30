import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  deleteDeliveryDriver,
  updateDeliveryDriver,
} from '@/db/repositories/delivery';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { updateDeliveryDriverSchema } from '@/lib/delivery/schemas';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  driverId: z.string().uuid('Identifiant de livreur invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; driverId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, driverId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateDeliveryDriverSchema.parse(rawBody);
    const driver = await updateDeliveryDriver(
      establishmentId,
      session.user.id,
      driverId,
      input
    );

    return NextResponse.json({ driver }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; driverId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, driverId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:manage'
    );

    const result = await deleteDeliveryDriver(
      establishmentId,
      session.user.id,
      driverId
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

