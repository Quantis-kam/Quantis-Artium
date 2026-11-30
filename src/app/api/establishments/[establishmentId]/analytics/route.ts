import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getEstablishmentAnalytics } from '@/db/repositories/analytics';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { analyticsRangeSchema } from '@/lib/growth/schemas';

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
      'analytics:read'
    );

    const range = analyticsRangeSchema.parse(
      request.nextUrl.searchParams.get('range') ?? undefined
    );
    const analytics = await getEstablishmentAnalytics(establishmentId, range);

    return NextResponse.json({ analytics }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

