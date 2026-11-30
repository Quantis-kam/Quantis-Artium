import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { dispatchDelivery } from '@/db/repositories/delivery';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { dispatchDeliverySchema } from '@/lib/delivery/schemas';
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
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = dispatchDeliverySchema.parse(rawBody);
    const delivery = await dispatchDelivery(
      establishmentId,
      session.user.id,
      deliveryId,
      input
    );

    return NextResponse.json({ delivery }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

