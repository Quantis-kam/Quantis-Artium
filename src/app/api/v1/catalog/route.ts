import { NextResponse, type NextRequest } from 'next/server';
import {
  authenticatePublicApiKey,
  getPublicApiCatalog,
} from '@/db/repositories/platform';
import { handleApiError } from '@/lib/errors';

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const client = await authenticatePublicApiKey(
      request.headers.get('authorization'),
      'catalog:read'
    );
    const data = await getPublicApiCatalog(client.establishmentId, client.scopes);

    return NextResponse.json(
      {
        data,
        meta: {
          apiVersion: 'v1',
          plan: client.plan,
          scopes: client.scopes,
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

