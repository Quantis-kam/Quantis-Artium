import { NextResponse, type NextRequest } from 'next/server';
import { checkPublicAvailabilityBySlug } from '@/db/repositories/reservations';
import { AppError, handleApiError } from '@/lib/errors';
import { availabilityQuerySchema } from '@/lib/reservations/schemas';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const query = availabilityQuerySchema.parse({
      startsAt: request.nextUrl.searchParams.get('startsAt'),
      endsAt: request.nextUrl.searchParams.get('endsAt'),
      kind: request.nextUrl.searchParams.get('kind') ?? undefined,
      partySize: request.nextUrl.searchParams.get('partySize') ?? undefined,
    });

    const resources = await checkPublicAvailabilityBySlug(slug, query);
    if (!resources) {
      throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
    }

    return NextResponse.json({ resources }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

