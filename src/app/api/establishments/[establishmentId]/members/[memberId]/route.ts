import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  removeEstablishmentMember,
  updateEstablishmentMember,
} from '@/db/repositories/auth';
import { parseJsonBody } from '@/lib/auth/http';
import { updateMemberSchema } from '@/lib/auth/schemas';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  memberId: z.string().uuid('Identifiant membre invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; memberId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, memberId } = paramsSchema.parse(
      await context.params
    );
    const membership = assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'members:manage_staff'
    );

    const rawBody = await parseJsonBody(request);
    const patch = updateMemberSchema.parse(rawBody);

    const updated = await updateEstablishmentMember(
      establishmentId,
      session.user.id,
      membership.role,
      memberId,
      patch
    );

    return NextResponse.json({ member: updated }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; memberId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, memberId } = paramsSchema.parse(
      await context.params
    );
    const membership = assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'members:manage_staff'
    );

    await removeEstablishmentMember(
      establishmentId,
      session.user.id,
      membership.role,
      memberId
    );

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

