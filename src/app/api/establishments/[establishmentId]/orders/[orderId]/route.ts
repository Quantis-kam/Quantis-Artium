import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { updateEstablishmentOrderStatus } from '@/db/repositories/orders';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateOrderStatusSchema } from '@/lib/orders/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  orderId: z.string().uuid('Identifiant de commande invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; orderId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, orderId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'orders:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateOrderStatusSchema.parse(rawBody);

    const order = await updateEstablishmentOrderStatus(
      establishmentId,
      session.user.id,
      orderId,
      input.status
    );

    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

