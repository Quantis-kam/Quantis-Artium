import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listEstablishmentDeliveries } from '@/db/repositories/delivery';
import type { DeliveryStatus } from '@/db/schema/enums';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { DELIVERY_STATUSES } from '@/lib/delivery/schemas';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

const querySchema = z.object({
  scope: z.enum(['all', 'mine']).default('all'),
  status: z.enum(DELIVERY_STATUSES).optional(),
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
      'delivery:read'
    );

    const sp = request.nextUrl.searchParams;
    const parsedQuery = querySchema.parse({
      scope: sp.get('scope') ?? undefined,
      status: (sp.get('status') ?? undefined) as DeliveryStatus | undefined,
    });

    const deliveries = await listEstablishmentDeliveries(establishmentId, {
      scope: parsedQuery.scope,
      userId: session.user.id,
      status: parsedQuery.status,
    });

    return NextResponse.json({ deliveries }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

