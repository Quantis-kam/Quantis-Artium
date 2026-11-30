import { NextResponse, type NextRequest } from 'next/server';
import { processSignedPaymentWebhook } from '@/db/repositories/payments';
import { AppError, handleApiError } from '@/lib/errors';
import { verifyPaymentWebhookSignature } from '@/lib/payments/adapter';
import { paymentWebhookPayloadSchema } from '@/lib/payments/schemas';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-quantis-signature');

    if (!verifyPaymentWebhookSignature(rawBody, signature)) {
      throw new AppError(
        401,
        'UNAUTHORIZED',
        'Signature webhook de paiement invalide.'
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      throw new AppError(400, 'VALIDATION_ERROR', 'Corps JSON webhook invalide.');
    }

    const payload = paymentWebhookPayloadSchema.parse(parsedJson);
    const result = await processSignedPaymentWebhook(payload);

    return NextResponse.json(
      {
        ok: true,
        idempotent: result.idempotent,
        transaction: result.transaction,
      },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

