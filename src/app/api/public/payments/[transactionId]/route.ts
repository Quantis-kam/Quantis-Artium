import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getPublicPaymentSummary } from '@/db/repositories/payments';
import { AppError, handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  transactionId: z.string().uuid('Identifiant de transaction invalide.'),
});

const querySchema = z.object({
  est: z.string().uuid('Identifiant établissement invalide.'),
  token: z.string().trim().min(16).max(128),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ transactionId: string }> }
): Promise<NextResponse> {
  try {
    const { transactionId } = paramsSchema.parse(await context.params);
    const parsed = querySchema.safeParse({
      est: request.nextUrl.searchParams.get('est'),
      token: request.nextUrl.searchParams.get('token'),
    });

    if (!parsed.success) {
      throw new AppError(404, 'NOT_FOUND', 'Session de paiement introuvable.');
    }

    const payment = await getPublicPaymentSummary(
      transactionId,
      parsed.data.est,
      parsed.data.token
    );

    if (!payment) {
      throw new AppError(404, 'NOT_FOUND', 'Session de paiement introuvable.');
    }

    return NextResponse.json({ payment }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

