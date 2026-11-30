import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createStaffShift,
  listEstablishmentStaffShifts,
} from '@/db/repositories/operations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createStaffShiftSchema } from '@/lib/operations/schemas';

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
      'schedule:read'
    );

    const data = await listEstablishmentStaffShifts(establishmentId);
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
      'schedule:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = createStaffShiftSchema.parse(rawBody);
    const shift = await createStaffShift(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ shift }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

