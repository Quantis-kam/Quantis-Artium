import { NextResponse, type NextRequest } from 'next/server';
import { getPublishedTourByQrSlug } from '@/db/repositories/tours';
import { AppError, handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ qrCodeSlug: string }> }
): Promise<NextResponse> {
  try {
    const { qrCodeSlug } = await context.params;
    const data = await getPublishedTourByQrSlug(qrCodeSlug);

    if (!data) {
      throw new AppError(404, 'NOT_FOUND', 'Visite publique introuvable.');
    }

    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

