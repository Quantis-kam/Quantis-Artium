import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createLoyaltyAccount,
  listEstablishmentLoyalty,
} from '@/db/repositories/loyalty';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createLoyaltyAccountSchema } from '@/lib/growth/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'loyalty:read'
    );

    const search = request.nextUrl.searchParams.get('q') ?? undefined;
    const data = await listEstablishmentLoyalty(establishmentId, search);
    return NextResponse.json(data, { status: 200 });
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
      'loyalty:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = createLoyaltyAccountSchema.parse(rawBody);
    const account = await createLoyaltyAccount(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ account }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

