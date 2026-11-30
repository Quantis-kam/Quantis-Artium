import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getPublicImmersiveSpaceAssetObject } from '@/db/repositories/spatial';
import { handleApiError } from '@/lib/errors';

const paramsSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  spaceSlug: z.string().trim().min(1).max(120),
});

const variantSchema = z.enum(['primary', 'mobile']).default('primary');

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string; spaceSlug: string }> }
): Promise<NextResponse> {
  try {
    const { slug, spaceSlug } = paramsSchema.parse(await context.params);
    const variant = variantSchema.parse(
      request.nextUrl.searchParams.get('variant') ?? undefined
    );

    const asset = await getPublicImmersiveSpaceAssetObject(
      slug,
      spaceSlug,
      variant
    );

    return new NextResponse(new Uint8Array(asset.body), {
      status: 200,
      headers: {
        'Content-Type': asset.contentType,
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

