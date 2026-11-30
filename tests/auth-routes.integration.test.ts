import { inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { establishments, users } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';

let currentCookieToken: string | undefined;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && currentCookieToken
        ? { name, value: currentCookieToken }
        : undefined,
  }),
}));

import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as meGet } from '@/app/api/auth/me/route';
import { POST as registerPost } from '@/app/api/auth/register/route';
import {
  DELETE as memberDelete,
  PATCH as memberPatch,
} from '@/app/api/establishments/[establishmentId]/members/[memberId]/route';
import {
  GET as membersGet,
  POST as membersPost,
} from '@/app/api/establishments/[establishmentId]/members/route';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'QuantisDemo2026!';

function makeJsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Routes API Auth & Équipe (HTTP end-to-end)', () => {
  const createdUserIds: string[] = [];
  const createdEstablishmentIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    currentCookieToken = undefined;
    const { db: adminDb } = getAdminDb();
    if (createdEstablishmentIds.length > 0) {
      await adminDb
        .delete(establishments)
        .where(inArray(establishments.id, createdEstablishmentIds));
    }
    if (createdUserIds.length > 0) {
      await adminDb.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDbConnections();
  });

  it('refuse GET /api/auth/me sans cookie (401)', async () => {
    currentCookieToken = undefined;
    const response = await meGet();
    expect(response.status).toBe(401);
  });

  it('gère un cycle complet inscription partenaire -> gestion équipe -> déconnexion', async () => {
    currentCookieToken = undefined;
    const partnerEmail = `route.owner.${crypto.randomUUID()}@quantis-test.example`;

    const registerRes = await registerPost(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        mode: 'partner',
        fullName: 'Mariam Ouattara',
        email: partnerEmail,
        password: 'PartnerRoutePassword2026!',
        establishmentName: 'Bistro Riviera Test',
        establishmentType: 'restaurant',
        city: 'Abidjan',
        country: 'CI',
      })
    );

    expect(registerRes.status).toBe(201);
    const cookie = registerRes.cookies.get(SESSION_COOKIE_NAME);
    expect(cookie?.value).toBeTruthy();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('lax');

    currentCookieToken = cookie?.value;

    const registerBody = (await registerRes.json()) as {
      user: { id: string; email: string };
      activeMembership: { establishmentId: string; role: string } | null;
    };
    createdUserIds.push(registerBody.user.id);
    const estId = registerBody.activeMembership!.establishmentId;
    createdEstablishmentIds.push(estId);
    expect(registerBody.activeMembership?.role).toBe('owner');

    // GET /api/auth/me avec le cookie
    const meRes = await meGet();
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as { user: { email: string } };
    expect(meBody.user.email).toBe(partnerEmail);

    // Accès interdit sur un autre établissement (403)
    const crossTenantRes = await membersGet(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/members`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(crossTenantRes.status).toBe(403);

    // Ajout d'un membre du personnel (201)
    const staffEmail = `route.staff.${crypto.randomUUID()}@quantis-test.example`;
    const addRes = await membersPost(
      makeJsonRequest(
        `http://localhost:3000/api/establishments/${estId}/members`,
        'POST',
        {
          email: staffEmail,
          fullName: 'Koffi Yao',
          password: 'StaffRoutePassword2026!',
          role: 'staff',
        }
      ),
      { params: Promise.resolve({ establishmentId: estId }) }
    );
    expect(addRes.status).toBe(201);
    const addBody = (await addRes.json()) as {
      member: { membershipId: string; userId: string; role: string };
    };
    createdUserIds.push(addBody.member.userId);

    // Promotion en gérant via PATCH (200)
    const patchRes = await memberPatch(
      makeJsonRequest(
        `http://localhost:3000/api/establishments/${estId}/members/${addBody.member.membershipId}`,
        'PATCH',
        { role: 'manager' }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          memberId: addBody.member.membershipId,
        }),
      }
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      member: { role: string };
    };
    expect(patchBody.member.role).toBe('manager');

    // Suppression via DELETE (200)
    const deleteRes = await memberDelete(
      new NextRequest(
        `http://localhost:3000/api/establishments/${estId}/members/${addBody.member.membershipId}`,
        { method: 'DELETE' }
      ),
      {
        params: Promise.resolve({
          establishmentId: estId,
          memberId: addBody.member.membershipId,
        }),
      }
    );
    expect(deleteRes.status).toBe(200);

    // Déconnexion -> cookie révoqué et GET /me renvoie 401
    const logoutRes = await logoutPost();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.cookies.get(SESSION_COOKIE_NAME)?.value).toBe('');

    const meAfterLogout = await meGet();
    expect(meAfterLogout.status).toBe(401);
    currentCookieToken = undefined;
  });

  it('bloque l’accès équipe pour un compte personnel (staff -> 403)', async () => {
    currentCookieToken = undefined;

    const loginRes = await loginPost(
      makeJsonRequest('http://localhost:3000/api/auth/login', 'POST', {
        email: 'nadia.bamba@palmierdor.example',
        password: DEMO_PASSWORD,
      })
    );
    expect(loginRes.status).toBe(200);
    currentCookieToken = loginRes.cookies.get(SESSION_COOKIE_NAME)?.value;

    try {
      const membersRes = await membersGet(
        new NextRequest(
          `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/members`
        ),
        {
          params: Promise.resolve({
            establishmentId: SEED_IDS.establishments.palmier,
          }),
        }
      );
      expect(membersRes.status).toBe(403);
    } finally {
      await logoutPost();
      currentCookieToken = undefined;
    }
  });
});

