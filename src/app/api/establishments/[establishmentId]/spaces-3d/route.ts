import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createImmersiveSpace,
  listEstablishmentImmersiveSpaces,
} from '@/db/repositories/spatial';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createImmersiveSpaceSchema } from '@/lib/spatial/schemas';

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
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:read'
    );

    const spaces = await listEstablishmentImmersiveSpaces(establishmentId);
    return NextResponse.json({ spaces }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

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
      'spatial:write'
    );

    const rawBody = await parseJsonBody(request);
    const input = createImmersiveSpaceSchema.parse(rawBody);

    const space = await createImmersiveSpace(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ space }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

