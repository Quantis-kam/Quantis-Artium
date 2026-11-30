import { NextResponse, type NextRequest } from 'next/server';
import { createPublicReservationBySlug } from '@/db/repositories/reservations';
import { parseJsonBody } from '@/lib/auth/http';
import { getServerSession } from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createPublicReservationSchema } from '@/lib/reservations/schemas';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const session = await getServerSession();
    const rawBody = await parseJsonBody(request);
    const input = createPublicReservationSchema.parse(rawBody);

    const reservation = await createPublicReservationBySlug(
      slug,
      input,
      session?.user.id
    );

    return NextResponse.json({ reservation }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

