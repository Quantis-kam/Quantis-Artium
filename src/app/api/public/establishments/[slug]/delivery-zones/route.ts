import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { withPublicReadContext } from '@/db/context';
import { listPublicDeliveryZonesByEstablishmentId } from '@/db/repositories/delivery';
import { establishments } from '@/db/schema';
import { AppError, handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const cleanSlug = slug.trim();
    if (!cleanSlug || cleanSlug.length > 120) {
      throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
    }

    const est = await withPublicReadContext(async (tx) => {
      const rows = await tx
        .select({ id: establishments.id })
        .from(establishments)
        .where(
          and(
            eq(establishments.slug, cleanSlug),
            eq(establishments.status, 'active')
          )
        )
        .limit(1);
      return rows[0] ?? null;
    });

    if (!est) {
      throw new AppError(
        404,
        'NOT_FOUND',
        'Établissement introuvable ou indisponible.'
      );
    }

    const zones = await listPublicDeliveryZonesByEstablishmentId(est.id);
    return NextResponse.json({ zones }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

