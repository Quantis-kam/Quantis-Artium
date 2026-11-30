import { NextRequest, NextResponse } from 'next/server';
import { searchPublicEstablishments } from '@/db/repositories/directory';
import {
  extractRawDirectoryObject,
  publicDirectoryQuerySchema,
} from '@/lib/directory/schemas';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const raw = extractRawDirectoryObject(request.nextUrl.searchParams);
    const parsedQuery = publicDirectoryQuerySchema.parse(raw);

    const result = await searchPublicEstablishments(parsedQuery);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
