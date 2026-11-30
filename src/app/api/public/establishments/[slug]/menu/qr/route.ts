import { NextResponse, type NextRequest } from 'next/server';
import { canAccessMenuSlug } from '@/db/repositories/menu';
import { getServerSession } from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import {
  generateQrPngBuffer,
  generateQrSvg,
  resolvePublicMenuUrl,
} from '@/lib/qr';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const session = await getServerSession();
    const allowed = await canAccessMenuSlug(slug, session);

    if (!allowed) {
      throw new AppError(404, 'NOT_FOUND', 'Code QR du menu introuvable.');
    }

    const format = request.nextUrl.searchParams.get('format') ?? 'png';
    const download = request.nextUrl.searchParams.get('download') === '1';
    const rawTable = request.nextUrl.searchParams.get('table')?.trim() ?? '';
    const tableLabel = rawTable.length > 0 ? rawTable.slice(0, 40) : null;
    const origin = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
    const targetUrl = resolvePublicMenuUrl(slug, origin, tableLabel);
    const safeTableSuffix = tableLabel
      ? `-${tableLabel.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 24)}`
      : '';
    const safeFileBase =
      `${slug.replace(/[^a-zA-Z0-9_-]/g, '-') || 'menu'}${safeTableSuffix}`;

    if (format === 'svg') {
      const svg = await generateQrSvg(targetUrl);
      return new NextResponse(svg, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'no-store',
          ...(download
            ? {
                'Content-Disposition': `attachment; filename="qr-menu-${safeFileBase}.svg"`,
              }
            : {}),
        },
      });
    }

    const png = await generateQrPngBuffer(targetUrl);
    return new NextResponse(new Uint8Array(png), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store',
        ...(download
          ? {
              'Content-Disposition': `attachment; filename="qr-menu-${safeFileBase}.png"`,
            }
          : {}),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

