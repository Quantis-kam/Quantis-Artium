import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createCaptureRequest,
  listEstablishmentCaptureRequests,
  listUserCaptureRequests,
} from '@/db/repositories/capture-requests';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  getServerSession,
  requireServerSession,
} from '@/lib/auth/session';
import { createCaptureRequestSchema } from '@/lib/capture/schemas';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const establishmentQuerySchema = z.string().uuid('Identifiant établissement invalide.');

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const establishmentIdParam =
      request.nextUrl.searchParams.get('establishmentId');

    if (establishmentIdParam) {
      const establishmentId =
        establishmentQuerySchema.parse(establishmentIdParam);
      assertSessionEstablishmentPermission(
        session,
        establishmentId,
        'capture_requests:read'
      );
      const requests = await listEstablishmentCaptureRequests(establishmentId);
      return NextResponse.json({ requests }, { status: 200 });
    }

    const requests = await listUserCaptureRequests(session.user.id);
    return NextResponse.json({ requests }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await getServerSession();
    const rawBody = await parseJsonBody(request);
    const input = createCaptureRequestSchema.parse(rawBody);

    let establishmentId: string | undefined;
    if (session && input.forActiveEstablishment && session.activeMembership) {
      assertSessionEstablishmentPermission(
        session,
        session.activeMembership.establishmentId,
        'capture_requests:create'
      );
      establishmentId = session.activeMembership.establishmentId;
    }

    const created = await createCaptureRequest(input, {
      userId: session?.user.id,
      establishmentId,
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

