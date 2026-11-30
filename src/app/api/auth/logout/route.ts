import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { revokeSessionByToken } from '@/db/repositories/auth';
import {
  clearSessionCookie,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

export async function POST(): Promise<NextResponse> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    await revokeSessionByToken(rawToken);

    const response = NextResponse.json({ ok: true }, { status: 200 });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

