import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { recordLoyaltyTransaction } from '@/db/repositories/loyalty';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createLoyaltyTransactionSchema } from '@/lib/growth/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  accountId: z.string().uuid('Identifiant compte fidélité invalide.'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; accountId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, accountId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'loyalty:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = createLoyaltyTransactionSchema.parse(rawBody);
    const result = await recordLoyaltyTransaction(
      establishmentId,
      session.user.id,
      accountId,
      input
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

