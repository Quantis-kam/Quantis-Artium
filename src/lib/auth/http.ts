import type { NextRequest } from 'next/server';
import type { RequestMetadata } from '@/db/repositories/auth';
import { AppError } from '@/lib/errors';
import type { AuthenticatedSession } from './session';

export async function parseJsonBody(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Corps JSON invalide.');
  }
}

export function extractRequestMetadata(request: NextRequest): RequestMetadata {
  const userAgent = request.headers.get('user-agent') ?? undefined;
  const forwardedFor = request.headers.get('x-forwarded-for');
  const ipAddress = forwardedFor
    ? forwardedFor.split(',')[0]?.trim()
    : (request.headers.get('x-real-ip') ?? undefined);

  return { userAgent, ipAddress };
}

export function serializeSessionResponse(session: AuthenticatedSession) {
  return {
    user: session.user,
    activeMembership: session.activeMembership,
    memberships: session.memberships,
    expiresAt: session.expiresAt.toISOString(),
  };
}
