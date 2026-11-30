import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  computePaymentStatsFromList,
  listEstablishmentPayments,
} from '@/db/repositories/payments';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import {
  paymentProviderSchema,
  paymentStatusSchema,
} from '@/lib/payments/schemas';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

const querySchema = z.object({
  status: paymentStatusSchema.optional(),
  provider: paymentProviderSchema.optional(),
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
      'payments:read'
    );

    const filters = querySchema.parse({
      status: request.nextUrl.searchParams.get('status') ?? undefined,
      provider: request.nextUrl.searchParams.get('provider') ?? undefined,
    });

    const transactions = await listEstablishmentPayments(
      establishmentId,
      filters
    );
    const stats = computePaymentStatsFromList(transactions);

    return NextResponse.json({ transactions, stats }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

