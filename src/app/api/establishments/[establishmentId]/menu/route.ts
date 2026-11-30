import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { listEstablishmentMenu } from '@/db/repositories/menu';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(session, establishmentId, 'menu:read');

    const menu = await listEstablishmentMenu(establishmentId);
    return NextResponse.json(menu, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

