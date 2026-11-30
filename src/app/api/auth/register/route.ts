import { NextResponse, type NextRequest } from 'next/server';
import {
  registerClientAccount,
  registerPartnerWithEstablishment,
} from '@/db/repositories/auth';
import {
  extractRequestMetadata,
  parseJsonBody,
  serializeSessionResponse,
} from '@/lib/auth/http';
import { registerSchema } from '@/lib/auth/schemas';
import { setSessionCookie } from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const rawBody = await parseJsonBody(request);
    const input = registerSchema.parse(rawBody);
    const meta = extractRequestMetadata(request);

    const result =
      input.mode === 'partner'
        ? await registerPartnerWithEstablishment(input, meta)
        : await registerClientAccount(input, meta);

    const response = NextResponse.json(
      serializeSessionResponse(result.session),
      { status: 201 }
    );
    setSessionCookie(response, result.rawToken, result.session.expiresAt);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

