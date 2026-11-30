import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { closeCashRegisterSession } from '@/db/repositories/operations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { closeCashSessionSchema } from '@/lib/operations/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  sessionId: z.string().uuid('Identifiant de caisse invalide.'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; sessionId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, sessionId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'cashier:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = closeCashSessionSchema.parse(rawBody);
    const closed = await closeCashRegisterSession(
      establishmentId,
      session.user.id,
      sessionId,
      input
    );

    return NextResponse.json({ session: closed }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

