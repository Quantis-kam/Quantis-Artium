import { NextResponse, type NextRequest } from 'next/server';
import { authenticateWithPassword } from '@/db/repositories/auth';
import {
  extractRequestMetadata,
  parseJsonBody,
  serializeSessionResponse,
} from '@/lib/auth/http';
import { loginSchema } from '@/lib/auth/schemas';
import { setSessionCookie } from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const rawBody = await parseJsonBody(request);
    const input = loginSchema.parse(rawBody);
    const meta = extractRequestMetadata(request);

    const { rawToken, session } = await authenticateWithPassword(
      input.email,
      input.password,
      meta
    );

    const response = NextResponse.json(serializeSessionResponse(session), {
      status: 200,
    });
    setSessionCookie(response, rawToken, session.expiresAt);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

