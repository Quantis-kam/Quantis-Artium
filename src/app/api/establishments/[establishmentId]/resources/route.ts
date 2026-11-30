import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createEstablishmentResource,
  listEstablishmentResources,
} from '@/db/repositories/reservations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createResourceSchema } from '@/lib/reservations/schemas';

export const dynamic = 'force-dynamic';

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
      'reservations:read'
    );

    const resources = await listEstablishmentResources(establishmentId);
    return NextResponse.json({ resources }, { status: 200 });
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
      'reservations:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = createResourceSchema.parse(rawBody);
    const resource = await createEstablishmentResource(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ resource }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

