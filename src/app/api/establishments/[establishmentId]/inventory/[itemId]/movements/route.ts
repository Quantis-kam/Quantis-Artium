import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { recordInventoryMovement } from '@/db/repositories/operations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createInventoryMovementSchema } from '@/lib/operations/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  itemId: z.string().uuid('Identifiant article invalide.'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; itemId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, itemId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'inventory:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = createInventoryMovementSchema.parse(rawBody);
    const result = await recordInventoryMovement(
      establishmentId,
      session.user.id,
      itemId,
      input
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

