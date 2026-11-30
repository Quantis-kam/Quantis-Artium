import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  deleteMenuCategory,
  updateMenuCategory,
} from '@/db/repositories/menu';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateMenuCategorySchema } from '@/lib/menu/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  categoryId: z.string().uuid('Identifiant catégorie invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; categoryId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, categoryId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'menu:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateMenuCategorySchema.parse(rawBody);

    const category = await updateMenuCategory(
      establishmentId,
      session.user.id,
      categoryId,
      input
    );

    return NextResponse.json({ category }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; categoryId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, categoryId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'menu:write'
    );

    const result = await deleteMenuCategory(
      establishmentId,
      session.user.id,
      categoryId
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

