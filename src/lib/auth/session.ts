import crypto from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { withAuthContext } from '@/db/context';
import {
  establishmentMembers,
  establishments,
  sessions,
  users,
} from '@/db/schema';
import type {
  EstablishmentStatus,
  EstablishmentType,
  MemberRole,
  SubscriptionPlan,
} from '@/db/schema/enums';
import { AppError } from '@/lib/errors';
import {
  getPermissionsForRole,
  hasPermission,
  type Permission,
} from './permissions';

export const SESSION_COOKIE_NAME = 'quantis_session';
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  isPlatformAdmin: boolean;
}

export interface SessionMembership {
  membershipId: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  establishmentType: EstablishmentType;
  establishmentPlan: SubscriptionPlan;
  establishmentStatus: EstablishmentStatus;
  city: string;
  country: string;
  role: MemberRole;
  permissions: readonly Permission[];
}

export interface AuthenticatedSession {
  sessionId: string;
  expiresAt: Date;
  user: SessionUser;
  memberships: SessionMembership[];
  activeMembership: SessionMembership | null;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function computeSessionExpiry(now = new Date()): Date {
  return new Date(now.getTime() + SESSION_TTL_MS);
}

function shouldUseSecureCookies(): boolean {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? '';
  return appUrl.startsWith('https://');
}

export function setSessionCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookies(),
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookies(),
    path: '/',
    maxAge: 0,
  });
}

export async function getSessionContextFromToken(
  rawToken: string | undefined | null
): Promise<AuthenticatedSession | null> {
  if (!rawToken || rawToken.length < 16) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  return withAuthContext(async (tx) => {
    const rows = await tx
      .select({
        sessionId: sessions.id,
        expiresAt: sessions.expiresAt,
        activeEstablishmentId: sessions.activeEstablishmentId,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        isPlatformAdmin: users.isPlatformAdmin,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    // Active le périmètre RLS utilisateur pour ne lire que ses adhésions
    await tx.execute(
      sql`SELECT set_config('app.current_user_id', ${row.userId}, true)`
    );

    const membershipRows = await tx
      .select({
        membershipId: establishmentMembers.id,
        role: establishmentMembers.role,
        establishmentId: establishments.id,
        establishmentSlug: establishments.slug,
        establishmentName: establishments.name,
        establishmentType: establishments.type,
        establishmentPlan: establishments.plan,
        establishmentStatus: establishments.status,
        city: establishments.city,
        country: establishments.country,
      })
      .from(establishmentMembers)
      .innerJoin(
        establishments,
        eq(establishmentMembers.establishmentId, establishments.id)
      )
      .where(
        and(
          eq(establishmentMembers.userId, row.userId),
          eq(establishmentMembers.isActive, true)
        )
      )
      .orderBy(establishments.name);

    const memberships: SessionMembership[] = membershipRows.map((m) => ({
      ...m,
      permissions: getPermissionsForRole(m.role),
    }));

    const activeMembership =
      memberships.find(
        (m) => m.establishmentId === row.activeEstablishmentId
      ) ??
      memberships.find((m) => m.role !== 'client') ??
      memberships[0] ??
      null;

    return {
      sessionId: row.sessionId,
      expiresAt: row.expiresAt,
      user: {
        id: row.userId,
        email: row.email,
        fullName: row.fullName,
        phone: row.phone,
        isPlatformAdmin: row.isPlatformAdmin,
      },
      memberships,
      activeMembership,
    };
  });
}

export async function getServerSession(): Promise<AuthenticatedSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionContextFromToken(token);
}

export async function requireServerSession(): Promise<AuthenticatedSession> {
  const session = await getServerSession();
  if (!session) {
    throw new AppError(
      401,
      'UNAUTHORIZED',
      'Authentification requise pour accéder à cette ressource.'
    );
  }
  return session;
}

export function assertSessionEstablishmentPermission(
  session: AuthenticatedSession,
  establishmentId: string,
  permission: Permission
): SessionMembership {
  const membership = session.memberships.find(
    (m) => m.establishmentId === establishmentId
  );
  if (!membership) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous n'appartenez pas à cet établissement."
    );
  }
  if (!hasPermission(membership.role, permission)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vos permissions actuelles ne permettent pas d'effectuer cette action."
    );
  }
  return membership;
}

