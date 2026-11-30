import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { deleteMenuItem, updateMenuItem } from '@/db/repositories/menu';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateMenuItemSchema } from '@/lib/menu/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  itemId: z.string().uuid("Identifiant d'article invalide."),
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
      'menu:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateMenuItemSchema.parse(rawBody);

    const item = await updateMenuItem(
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

export async function DELETE(
  _request: NextRequest,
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
      'menu:write'
    );

    const result = await deleteMenuItem(
      establishmentId,
      session.user.id,
      itemId
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

