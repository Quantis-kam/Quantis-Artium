import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { refundEstablishmentPayment } from '@/db/repositories/payments';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  transactionId: z.string().uuid('Identifiant de transaction invalide.'),
});

export async function POST(
  _request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; transactionId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, transactionId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'payments:refund'
    );

    const transaction = await refundEstablishmentPayment(
      establishmentId,
      session.user.id,
      transactionId
    );

    return NextResponse.json({ transaction }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

