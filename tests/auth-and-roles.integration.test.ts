import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withAuthContext } from '@/db/context';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import {
  addEstablishmentMember,
  authenticateWithPassword,
  listEstablishmentMembers,
  registerClientAccount,
  registerPartnerWithEstablishment,
  removeEstablishmentMember,
  revokeSessionByToken,
  switchSessionActiveEstablishment,
  updateEstablishmentMember,
} from '@/db/repositories/auth';
import { establishments, sessions, users } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import {
  hashPassword,
  verifyPasswordConstantTime,
} from '@/lib/auth/password';
import {
  assertSessionEstablishmentPermission,
  getSessionContextFromToken,
  hashSessionToken,
} from '@/lib/auth/session';
import { AppError } from '@/lib/errors';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'QuantisDemo2026!';

describe('Authentification Argon2id, sessions HTTP-only et rôles (Étape 2)', () => {
  const createdUserIds: string[] = [];
  const createdEstablishmentIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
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

  it('hache les mots de passe avec Argon2id et vérifie en temps constant', async () => {
    const hash = await hashPassword('MonMotDePasseSecurise99!');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('MonMotDePasseSecurise99!');

    expect(
      await verifyPasswordConstantTime(hash, 'MonMotDePasseSecurise99!')
    ).toBe(true);
    expect(await verifyPasswordConstantTime(hash, 'MauvaisMotDePasse')).toBe(
      false
    );
    expect(
      await verifyPasswordConstantTime('!demo-auth-pending-step-2', 'x')
    ).toBe(false);
    expect(await verifyPasswordConstantTime(null, 'x')).toBe(false);
  });

  it('authentifie les comptes démo et ne stocke jamais le jeton brut en base', async () => {
    const { rawToken, session } = await authenticateWithPassword(
      'aminata.kone@palmierdor.example',
      DEMO_PASSWORD
    );

    try {
      expect(session.user.email).toBe('aminata.kone@palmierdor.example');
      expect(session.activeMembership?.establishmentId).toBe(
        SEED_IDS.establishments.palmier
      );
      expect(session.activeMembership?.role).toBe('owner');
      expect(session.activeMembership?.permissions).toContain(
        'establishment:billing'
      );

      // Le jeton stocké en base est uniquement le digest SHA-256
      const storedRows = await withAuthContext(async (tx) => {
        return tx
          .select({ tokenHash: sessions.tokenHash })
          .from(sessions)
          .where(eq(sessions.id, session.sessionId));
      });
      expect(storedRows).toHaveLength(1);
      expect(storedRows[0]?.tokenHash).toBe(hashSessionToken(rawToken));
      expect(storedRows[0]?.tokenHash).not.toBe(rawToken);

      const loaded = await getSessionContextFromToken(rawToken);
      expect(loaded?.user.id).toBe(session.user.id);
    } finally {
      await revokeSessionByToken(rawToken);
    }

    const afterLogout = await getSessionContextFromToken(rawToken);
    expect(afterLogout).toBeNull();
  });

  it('rejette un mot de passe invalide avec 401 UNAUTHORIZED', async () => {
    await expect(
      authenticateWithPassword(
        'aminata.kone@palmierdor.example',
        'MotDePasseInvalide123'
      )
    ).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  });

  it('inscrit un client autonome puis bloque les doublons d’e-mail', async () => {
    const uniqueEmail = `client.${crypto.randomUUID()}@quantis-test.example`;
    const { rawToken, session } = await registerClientAccount({
      mode: 'client',
      fullName: 'Awa Coulibaly',
      email: uniqueEmail,
      phone: '+225 07 12 34 56 78',
      password: 'PasswordClient2026!',
    });

    createdUserIds.push(session.user.id);

    try {
      expect(session.user.email).toBe(uniqueEmail);
      expect(session.memberships).toHaveLength(0);
      expect(session.activeMembership).toBeNull();

      await expect(
        registerClientAccount({
          mode: 'client',
          fullName: 'Autre Nom',
          email: uniqueEmail,
          password: 'PasswordClient2026!',
        })
      ).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
    } finally {
      await revokeSessionByToken(rawToken);
    }
  });

  it('inscrit un partenaire avec création atomique d’établissement et rôle propriétaire', async () => {
    const uniqueEmail = `owner.${crypto.randomUUID()}@quantis-test.example`;
    const { rawToken, session } = await registerPartnerWithEstablishment({
      mode: 'partner',
      fullName: 'Ibrahim Sarr',
      email: uniqueEmail,
      phone: '+221 77 100 20 30',
      password: 'PartnerPassword2026!',
      establishmentName: 'Hôtel Les Alizés Test',
      establishmentType: 'hotel_restaurant',
      city: 'Saly',
      country: 'SN',
    });

    createdUserIds.push(session.user.id);
    if (session.activeMembership) {
      createdEstablishmentIds.push(session.activeMembership.establishmentId);
    }

    try {
      expect(session.activeMembership).not.toBeNull();
      expect(session.activeMembership?.role).toBe('owner');
      expect(session.activeMembership?.establishmentStatus).toBe('draft');

      const members = await listEstablishmentMembers(
        session.activeMembership!.establishmentId
      );
      expect(members).toHaveLength(1);
      expect(members[0]?.email).toBe(uniqueEmail);
      expect(members[0]?.role).toBe('owner');
    } finally {
      await revokeSessionByToken(rawToken);
    }
  });

  it('applique la hiérarchie RBAC et l’isolation inter-établissements sur l’équipe', async () => {
    const ownerAuth = await authenticateWithPassword(
      'aminata.kone@palmierdor.example',
      DEMO_PASSWORD
    );
    const managerAuth = await authenticateWithPassword(
      'karim.diallo@palmierdor.example',
      DEMO_PASSWORD
    );
    const staffAuth = await authenticateWithPassword(
      'nadia.bamba@palmierdor.example',
      DEMO_PASSWORD
    );

    const staffTestEmail = `staff.${crypto.randomUUID()}@palmierdor.example`;
    let addedMembershipId: string | undefined;

    try {
      // Un membre du personnel ne peut pas lire ni gérer l'équipe
      expect(() =>
        assertSessionEstablishmentPermission(
          staffAuth.session,
          SEED_IDS.establishments.palmier,
          'members:read'
        )
      ).toThrowError(AppError);

      // Le propriétaire de Palmier d'Or n'a aucun droit sur Escale Lagune
      expect(() =>
        assertSessionEstablishmentPermission(
          ownerAuth.session,
          SEED_IDS.establishments.escale,
          'members:read'
        )
      ).toThrowError(AppError);

      // Le gérant ne peut pas créer un gérant ou un propriétaire
      await expect(
        addEstablishmentMember(
          SEED_IDS.establishments.palmier,
          managerAuth.session.user.id,
          'manager',
          {
            email: `mgr.${crypto.randomUUID()}@palmierdor.example`,
            fullName: 'Faux Gérant',
            password: 'TempPassword2026!',
            role: 'manager',
          }
        )
      ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

      // Le gérant peut ajouter un membre du personnel
      const createdMember = await addEstablishmentMember(
        SEED_IDS.establishments.palmier,
        managerAuth.session.user.id,
        'manager',
        {
          email: staffTestEmail,
          fullName: 'Oumar Konaté',
          password: 'TempPassword2026!',
          role: 'staff',
        }
      );
      addedMembershipId = createdMember.membershipId;
      createdUserIds.push(createdMember.userId);
      expect(createdMember.role).toBe('staff');

      // Le nouveau membre peut se connecter immédiatement
      const newStaffAuth = await authenticateWithPassword(
        staffTestEmail,
        'TempPassword2026!'
      );
      expect(newStaffAuth.session.activeMembership?.role).toBe('staff');

      // Le gérant désactive le membre -> la session perd immédiatement son accès
      const deactivated = await updateEstablishmentMember(
        SEED_IDS.establishments.palmier,
        managerAuth.session.user.id,
        'manager',
        createdMember.membershipId,
        { isActive: false }
      );
      expect(deactivated.isActive).toBe(false);

      const refreshedSession = await getSessionContextFromToken(
        newStaffAuth.rawToken
      );
      expect(refreshedSession?.memberships).toHaveLength(0);
      expect(refreshedSession?.activeMembership).toBeNull();

      await revokeSessionByToken(newStaffAuth.rawToken);

      // Protection du dernier propriétaire actif
      const palmierMembers = await listEstablishmentMembers(
        SEED_IDS.establishments.palmier
      );
      const ownerMembership = palmierMembers.find((m) => m.role === 'owner');
      expect(ownerMembership).toBeDefined();

      await expect(
        updateEstablishmentMember(
          SEED_IDS.establishments.palmier,
          ownerAuth.session.user.id,
          'owner',
          ownerMembership!.membershipId,
          { role: 'manager' }
        )
      ).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
    } finally {
      if (addedMembershipId) {
        await removeEstablishmentMember(
          SEED_IDS.establishments.palmier,
          ownerAuth.session.user.id,
          'owner',
          addedMembershipId
        ).catch(() => {});
      }
      await revokeSessionByToken(ownerAuth.rawToken);
      await revokeSessionByToken(managerAuth.rawToken);
      await revokeSessionByToken(staffAuth.rawToken);
    }
  });

  it('permet à un membre multi-sites de basculer d’établissement et bloque les accès non autorisés', async () => {
    const ownerEmail = `multi.${crypto.randomUUID()}@quantis-test.example`;
    const first = await registerPartnerWithEstablishment({
      mode: 'partner',
      fullName: 'Fatou Bâ',
      email: ownerEmail,
      password: 'MultiSitePassword2026!',
      establishmentName: 'Auberge Nord Test',
      establishmentType: 'hotel',
      city: 'Bouaké',
      country: 'CI',
    });

    createdUserIds.push(first.session.user.id);
    const est1Id = first.session.activeMembership!.establishmentId;
    createdEstablishmentIds.push(est1Id);

    // Ajoute le même utilisateur comme staff sur Palmier d'Or
    const palmierOwner = await authenticateWithPassword(
      'aminata.kone@palmierdor.example',
      DEMO_PASSWORD
    );

    const addedToPalmier = await addEstablishmentMember(
      SEED_IDS.establishments.palmier,
      palmierOwner.session.user.id,
      'owner',
      {
        email: ownerEmail,
        role: 'staff',
      }
    );

    try {
      await switchSessionActiveEstablishment(
        first.session.sessionId,
        first.session.user.id,
        SEED_IDS.establishments.palmier
      );

      const reloaded = await getSessionContextFromToken(first.rawToken);
      expect(reloaded?.activeMembership?.establishmentId).toBe(
        SEED_IDS.establishments.palmier
      );
      expect(reloaded?.activeMembership?.role).toBe('staff');

      // Refus si tentative de bascule vers Escale Lagune dont il n'est pas membre
      await expect(
        switchSessionActiveEstablishment(
          first.session.sessionId,
          first.session.user.id,
          SEED_IDS.establishments.escale
        )
      ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    } finally {
      await removeEstablishmentMember(
        SEED_IDS.establishments.palmier,
        palmierOwner.session.user.id,
        'owner',
        addedToPalmier.membershipId
      ).catch(() => {});
      await revokeSessionByToken(first.rawToken);
      await revokeSessionByToken(palmierOwner.rawToken);
    }
  });
});

