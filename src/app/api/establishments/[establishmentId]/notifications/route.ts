import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { listEstablishmentNotifications } from '@/db/repositories/notifications';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

const querySchema = z.object({
  channel: z.enum(['whatsapp', 'sms', 'email']).optional(),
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
      'notifications:read'
    );

    const filters = querySchema.parse({
      channel: request.nextUrl.searchParams.get('channel') ?? undefined,
    });

    const notifications = await listEstablishmentNotifications(
      establishmentId,
      filters
    );

    return NextResponse.json({ notifications }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

