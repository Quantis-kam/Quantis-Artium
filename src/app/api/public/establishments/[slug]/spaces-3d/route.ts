import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { listPublicImmersiveSpacesByEstablishmentSlug } from '@/db/repositories/spatial';
import { AppError, handleApiError } from '@/lib/errors';

const paramsSchema = z.object({
  slug: z.string().trim().min(1).max(120),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = paramsSchema.parse(await context.params);
    const data = await listPublicImmersiveSpacesByEstablishmentSlug(slug);
    if (!data) {
      throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
    }

    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

