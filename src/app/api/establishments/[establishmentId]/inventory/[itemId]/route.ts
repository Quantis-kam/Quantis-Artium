import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { updateInventoryItem } from '@/db/repositories/operations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateInventoryItemSchema } from '@/lib/operations/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  itemId: z.string().uuid('Identifiant article invalide.'),
});

export async function PATCH(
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
    const input = updateInventoryItemSchema.parse(rawBody);
    const item = await updateInventoryItem(
      establishmentId,
      session.user.id,
      itemId,
      input
    );

    return NextResponse.json({ item }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

