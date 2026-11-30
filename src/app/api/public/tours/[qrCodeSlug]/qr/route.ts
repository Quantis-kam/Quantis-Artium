import { NextResponse, type NextRequest } from 'next/server';
import { canAccessQrCodeSlug } from '@/db/repositories/tours';
import { getServerSession } from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import {
  generateQrPngBuffer,
  generateQrSvg,
  resolvePublicTourUrl,
} from '@/lib/qr';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ qrCodeSlug: string }> }
): Promise<NextResponse> {
  try {
    const { qrCodeSlug } = await context.params;
    const session = await getServerSession();
    const allowed = await canAccessQrCodeSlug(qrCodeSlug, session);

    if (!allowed) {
      throw new AppError(404, 'NOT_FOUND', 'Code QR introuvable.');
    }

    const format = request.nextUrl.searchParams.get('format') ?? 'png';
    const download = request.nextUrl.searchParams.get('download') === '1';
    const origin = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
    const targetUrl = resolvePublicTourUrl(qrCodeSlug, origin);
    const safeFileBase = qrCodeSlug.replace(/[^a-zA-Z0-9_-]/g, '-') || 'visite';

    if (format === 'svg') {
      const svg = await generateQrSvg(targetUrl);
      return new NextResponse(svg, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'no-store',
          ...(download
            ? {
                'Content-Disposition': `attachment; filename="qr-${safeFileBase}.svg"`,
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
              'Content-Disposition': `attachment; filename="qr-${safeFileBase}.png"`,
            }
          : {}),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

