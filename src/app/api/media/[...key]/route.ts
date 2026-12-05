import { NextResponse, type NextRequest } from 'next/server';
import sharp from 'sharp';
import { authorizeMediaKeyAccess } from '@/db/repositories/tours';
import { getServerSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import { getStorageAdapter } from '@/lib/storage';

const ALLOWED_RESIZE_WIDTHS = new Set([1024, 2048, 3072, 4096]);

function parseRequestedWidth(raw: string | null): number | null {
  if (!raw) {
    return null;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || !ALLOWED_RESIZE_WIDTHS.has(parsed)) {
    return null;
  }
  return parsed;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ key: string[] }> }
): Promise<NextResponse> {
  try {
    const { key } = await context.params;
    const rawKey = key.join('/');
    const hasSessionCookie = Boolean(
      request.cookies.get(SESSION_COOKIE_NAME)?.value
    );
    const session = hasSessionCookie ? await getServerSession() : null;
    const { safeKey, isPublic } = await authorizeMediaKeyAccess(
      rawKey,
      session
    );

    const stored = await getStorageAdapter().getObject(safeKey);
    if (!stored) {
      throw new AppError(404, 'NOT_FOUND', 'Fichier média introuvable.');
    }

    let body: Buffer = stored.body;
    let contentType = stored.contentType;

    const requestedWidth = parseRequestedWidth(
      request.nextUrl.searchParams.get('w')
    );
    if (requestedWidth && contentType.startsWith('image/')) {
      try {
        const meta = await sharp(stored.body).metadata();
        if (meta.width && meta.width > requestedWidth) {
          const quality = requestedWidth >= 4096 ? 76 : 78;
          body = await sharp(stored.body)
            .resize({ width: requestedWidth, withoutEnlargement: true })
            .webp({ quality, effort: 4 })
            .toBuffer();
          contentType = 'image/webp';
        }
      } catch {
        // En cas d'échec de redimensionnement, servir l'objet d'origine tel quel
      }
    }

    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'Content-Length': String(body.byteLength),
      'Cache-Control': isPublic
        ? 'public, max-age=31536000, immutable'
        : 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    };
    if (isPublic) {
      headers['CDN-Cache-Control'] = 'public, max-age=31536000, immutable';
      headers['Vercel-CDN-Cache-Control'] =
        'public, max-age=31536000, immutable';
    }

    return new NextResponse(new Uint8Array(body), {
      status: 200,
      headers,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

