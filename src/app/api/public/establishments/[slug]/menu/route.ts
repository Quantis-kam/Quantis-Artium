import { NextResponse, type NextRequest } from 'next/server';
import { getPublicMenuByEstablishmentSlug } from '@/db/repositories/menu';
import { AppError, handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const menu = await getPublicMenuByEstablishmentSlug(slug);

    if (!menu) {
      throw new AppError(404, 'NOT_FOUND', 'Carte introuvable ou inactive.');
    }

    return NextResponse.json(menu, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

