import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createMenuItem } from '@/db/repositories/menu';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createMenuItemSchema } from '@/lib/menu/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'menu:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = createMenuItemSchema.parse(rawBody);

    const item = await createMenuItem(establishmentId, session.user.id, input);

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

