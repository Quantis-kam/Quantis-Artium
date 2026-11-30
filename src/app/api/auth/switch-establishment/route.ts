import { NextResponse, type NextRequest } from 'next/server';
import { switchSessionActiveEstablishment } from '@/db/repositories/auth';
import { parseJsonBody, serializeSessionResponse } from '@/lib/auth/http';
import { switchEstablishmentSchema } from '@/lib/auth/schemas';
import {
  getServerSession,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const rawBody = await parseJsonBody(request);
    const input = switchEstablishmentSchema.parse(rawBody);

    await switchSessionActiveEstablishment(
      session.sessionId,
      session.user.id,
      input.establishmentId
    );

    const updated = await getServerSession();
    return NextResponse.json(
      updated ? serializeSessionResponse(updated) : { ok: true },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

