import { NextResponse, type NextRequest } from 'next/server';
import { createPublicOrderBySlug } from '@/db/repositories/orders';
import { parseJsonBody } from '@/lib/auth/http';
import { getServerSession } from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createPublicOrderSchema } from '@/lib/orders/schemas';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const session = await getServerSession();
    const rawBody = await parseJsonBody(request);
    const input = createPublicOrderSchema.parse(rawBody);

    const order = await createPublicOrderBySlug(
      slug,
      input,
      session?.user.id
    );

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

