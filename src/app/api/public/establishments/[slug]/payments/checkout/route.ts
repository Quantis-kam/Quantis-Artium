import { NextResponse, type NextRequest } from 'next/server';
import { initiatePublicPaymentBySlug } from '@/db/repositories/payments';
import { parseJsonBody } from '@/lib/auth/http';
import { getServerSession } from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { initiateCheckoutSchema } from '@/lib/payments/schemas';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const session = await getServerSession();
    const rawBody = await parseJsonBody(request);
    const input = initiateCheckoutSchema.parse(rawBody);

    const transaction = await initiatePublicPaymentBySlug(
      slug,
      input,
      session?.user.id
    );

    return NextResponse.json({ transaction }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

