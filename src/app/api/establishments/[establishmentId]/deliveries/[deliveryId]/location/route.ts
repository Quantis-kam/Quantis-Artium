import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { courierUpdateDeliveryLocation } from '@/db/repositories/delivery';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { courierLocationUpdateSchema } from '@/lib/delivery/schemas';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  deliveryId: z.string().uuid('Identifiant de course invalide.'),
});

export async function POST(
  request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; deliveryId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, deliveryId } = paramsSchema.parse(
      await context.params
    );
    const membership = assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:courier'
    );

    const rawBody = await parseJsonBody(request);
    const coords = courierLocationUpdateSchema.parse(rawBody);

    const delivery = await courierUpdateDeliveryLocation(
      establishmentId,
      session.user.id,
      membership.role,
      deliveryId,
      coords
    );

    return NextResponse.json({ delivery }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

