import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  addEstablishmentMember,
  listEstablishmentMembers,
} from '@/db/repositories/auth';
import { parseJsonBody } from '@/lib/auth/http';
import { addMemberSchema } from '@/lib/auth/schemas';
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
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'members:read'
    );

    const members = await listEstablishmentMembers(establishmentId);
    return NextResponse.json({ members }, { status: 200 });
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
    const membership = assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'members:manage_staff'
    );

    const rawBody = await parseJsonBody(request);
    const input = addMemberSchema.parse(rawBody);

    const created = await addEstablishmentMember(
      establishmentId,
      session.user.id,
      membership.role,
      input
    );

    return NextResponse.json({ member: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

