import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  getPublicPaymentSummary,
  processSignedPaymentWebhook,
} from '@/db/repositories/payments';
import { parseJsonBody } from '@/lib/auth/http';
import { AppError, handleApiError } from '@/lib/errors';
import { sandboxCompletePaymentSchema } from '@/lib/payments/schemas';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  transactionId: z.string().uuid('Identifiant de transaction invalide.'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ transactionId: string }> }
): Promise<NextResponse> {
  try {
    const driver = process.env.PAYMENT_GATEWAY_DRIVER ?? 'sandbox';
    if (driver !== 'sandbox') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Simulateur de paiement désactivé en environnement agrégateur réel.'
      );
    }

    const { transactionId } = paramsSchema.parse(await context.params);
    const rawBody = await parseJsonBody(request);
    const input = sandboxCompletePaymentSchema.parse(rawBody);

    const summary = await getPublicPaymentSummary(
      transactionId,
      input.establishmentId,
      input.token
    );

    if (!summary) {
      throw new AppError(404, 'NOT_FOUND', 'Session de paiement introuvable.');
    }

    const result = await processSignedPaymentWebhook({
      eventId: `wh_sbx_${crypto.randomBytes(6).toString('hex')}`,
      establishmentId: summary.establishmentId,
      providerReference: summary.providerReference,
      outcome: input.outcome,
    });

    return NextResponse.json(
      {
        transaction: result.transaction,
        returnPath: summary.returnPath,
      },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

