import { NextResponse, type NextRequest } from 'next/server';
import { authorizeMediaKeyAccess } from '@/db/repositories/tours';
import { getServerSession } from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import { getStorageAdapter } from '@/lib/storage';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ key: string[] }> }
): Promise<NextResponse> {
  try {
    const { key } = await context.params;
    const rawKey = key.join('/');
    const session = await getServerSession();
    const { safeKey, isPublic } = await authorizeMediaKeyAccess(
      rawKey,
      session
    );

    const stored = await getStorageAdapter().getObject(safeKey);
    if (!stored) {
      throw new AppError(404, 'NOT_FOUND', 'Fichier média introuvable.');
    }

    return new NextResponse(new Uint8Array(stored.body), {
      status: 200,
      headers: {
        'Content-Type': stored.contentType,
        'Cache-Control': isPublic
          ? 'public, max-age=31536000, immutable'
          : 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

