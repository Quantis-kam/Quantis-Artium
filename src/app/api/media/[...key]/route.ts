import { NextResponse, type NextRequest } from 'next/server';
import { authorizeMediaKeyAccess } from '@/db/repositories/tours';
import { getServerSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import { getStorageAdapter } from '@/lib/storage';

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

    const headers: Record<string, string> = {
      'Content-Type': stored.contentType,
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

    return new NextResponse(new Uint8Array(stored.body), {
      status: 200,
      headers,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

