import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { listEstablishmentOrders } from '@/db/repositories/orders';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { orderStatusSchema, serviceModeSchema } from '@/lib/orders/schemas';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

const querySchema = z.object({
  status: orderStatusSchema.optional(),
  serviceMode: serviceModeSchema.optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'orders:read'
    );

    const parsedQuery = querySchema.parse({
      status: request.nextUrl.searchParams.get('status') ?? undefined,
      serviceMode:
        request.nextUrl.searchParams.get('serviceMode') ?? undefined,
    });

    const orders = await listEstablishmentOrders(establishmentId, parsedQuery);
    return NextResponse.json({ orders }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

