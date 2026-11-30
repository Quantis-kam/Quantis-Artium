import { NextResponse, type NextRequest } from 'next/server';
import { updateUserOwnProfile } from '@/db/repositories/auth';
import { parseJsonBody, serializeSessionResponse } from '@/lib/auth/http';
import { updateOwnProfileSchema } from '@/lib/auth/schemas';
import { requireServerSession } from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    return NextResponse.json(serializeSessionResponse(session), {
      status: 200,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const rawBody = await parseJsonBody(request);
    const input = updateOwnProfileSchema.parse(rawBody);
    const updatedUser = await updateUserOwnProfile(session.user.id, input);

    return NextResponse.json({ user: updatedUser }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

