import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  deleteStaffShift,
  updateStaffShift,
} from '@/db/repositories/operations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { updateStaffShiftSchema } from '@/lib/operations/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  shiftId: z.string().uuid('Identifiant de créneau invalide.'),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; shiftId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, shiftId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'schedule:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = updateStaffShiftSchema.parse(rawBody);
    const shift = await updateStaffShift(
      establishmentId,
      session.user.id,
      shiftId,
      input
    );

    return NextResponse.json({ shift }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; shiftId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, shiftId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'schedule:manage'
    );

    await deleteStaffShift(establishmentId, session.user.id, shiftId);
    return NextResponse.json({ deleted: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

