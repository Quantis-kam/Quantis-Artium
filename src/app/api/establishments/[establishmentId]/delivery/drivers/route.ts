import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createDeliveryDriver,
  listEstablishmentDeliveryDrivers,
} from '@/db/repositories/delivery';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { createDeliveryDriverSchema } from '@/lib/delivery/schemas';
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

    const drivers = await listEstablishmentDeliveryDrivers(establishmentId);
    return NextResponse.json({ drivers }, { status: 200 });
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
    const input = createDeliveryDriverSchema.parse(rawBody);
    const driver = await createDeliveryDriver(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ driver }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

