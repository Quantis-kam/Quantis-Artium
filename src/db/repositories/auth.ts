import crypto from 'node:crypto';
import { and, count, eq, sql } from 'drizzle-orm';
import {
  withAuthContext,
  withEstablishmentContext,
  withOnboardingContext,
} from '@/db/context';
import {
  auditLogs,
  establishmentMembers,
  establishments,
  sessions,
  subscriptions,
  users,
} from '@/db/schema';
import type { Establishment } from '@/db/schema/establishments';
import type { MemberRole } from '@/db/schema/enums';
import {
  hashPassword,
  verifyPasswordConstantTime,
} from '@/lib/auth/password';
import {
  canManageMemberRole,
  getPermissionsForRole,
  hasPermission,
} from '@/lib/auth/permissions';
import type {
  AddMemberInput,
  CreateEstablishmentInput,
  RegisterClientInput,
  RegisterPartnerInput,
  UpdateMemberInput,
  UpdateOwnProfileInput,
} from '@/lib/auth/schemas';
import {
  computeSessionExpiry,
  generateSessionToken,
  getSessionContextFromToken,
  hashSessionToken,
  type AuthenticatedSession,
} from '@/lib/auth/session';
import { AppError } from '@/lib/errors';
import { getPlanEntitlements } from '@/lib/platform/plans';

export interface RequestMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export interface EstablishmentMemberView {
  membershipId: string;
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: MemberRole;
  isActive: boolean;
  createdAt: Date;
}

function getPgConstraintAndCode(error: unknown): {
  code?: string;
  constraint?: string;
} {
  if (!error || typeof error !== 'object') {
    return {};
  }
  const err = error as {
    code?: unknown;
    constraint_name?: unknown;
    constraint?: unknown;
    cause?: {
      code?: unknown;
      constraint_name?: unknown;
      constraint?: unknown;
    };
  };
  const code =
    typeof err.code === 'string'
      ? err.code
      : typeof err.cause?.code === 'string'
        ? err.cause.code
        : undefined;
  const constraint =
    typeof err.constraint_name === 'string'
      ? err.constraint_name
      : typeof err.constraint === 'string'
        ? err.constraint
        : typeof err.cause?.constraint_name === 'string'
          ? err.cause.constraint_name
          : typeof err.cause?.constraint === 'string'
            ? err.cause.constraint
            : undefined;
  return { code, constraint };
}

function slugifyEstablishmentName(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  return normalized.length > 0 ? normalized : 'etablissement';
}

export async function authenticateWithPassword(
  email: string,
  plainPassword: string,
  meta: RequestMetadata = {}
): Promise<{ rawToken: string; session: AuthenticatedSession }> {
  const normalizedEmail = email.trim().toLowerCase();

  const authResult = await withAuthContext(async (tx) => {
    const userRows = await tx
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        passwordHash: users.passwordHash,
        isPlatformAdmin: users.isPlatformAdmin,
      })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    const user = userRows[0];
    const passwordOk = await verifyPasswordConstantTime(
      user?.passwordHash,
      plainPassword
    );

    if (!user || !passwordOk) {
      throw new AppError(
        401,
        'UNAUTHORIZED',
        'Adresse e-mail ou mot de passe incorrect.'
      );
    }

    await tx.execute(
      sql`SELECT set_config('app.current_user_id', ${user.id}, true)`
    );

    const memberships = await tx
      .select({
        establishmentId: establishmentMembers.establishmentId,
        role: establishmentMembers.role,
      })
      .from(establishmentMembers)
      .where(
        and(
          eq(establishmentMembers.userId, user.id),
          eq(establishmentMembers.isActive, true)
        )
      );

    const preferredEstablishment =
      memberships.find((m) => m.role !== 'client')?.establishmentId ??
      memberships[0]?.establishmentId ??
      null;

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = computeSessionExpiry();

    await tx.insert(sessions).values({
      userId: user.id,
      tokenHash,
      activeEstablishmentId: preferredEstablishment,
      expiresAt,
      userAgent: meta.userAgent?.slice(0, 300),
      ipAddress: meta.ipAddress?.slice(0, 64),
    });

    return { rawToken };
  });

  const session = await getSessionContextFromToken(authResult.rawToken);
  if (!session) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      'Impossible de charger la session créée.'
    );
  }

  return { rawToken: authResult.rawToken, session };
}

export async function registerClientAccount(
  input: RegisterClientInput,
  meta: RequestMetadata = {}
): Promise<{ rawToken: string; session: AuthenticatedSession }> {
  const passwordHash = await hashPassword(input.password);
  const userId = crypto.randomUUID();
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = computeSessionExpiry();

  try {
    await withAuthContext(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        email: input.email,
        fullName: input.fullName,
        phone: input.phone ?? null,
        passwordHash,
        isPlatformAdmin: false,
      });

      await tx.execute(
        sql`SELECT set_config('app.current_user_id', ${userId}, true)`
      );

      await tx.insert(sessions).values({
        userId,
        tokenHash,
        activeEstablishmentId: null,
        expiresAt,
        userAgent: meta.userAgent?.slice(0, 300),
        ipAddress: meta.ipAddress?.slice(0, 64),
      });
    }, userId);
  } catch (error) {
    const pgErr = getPgConstraintAndCode(error);
    if (pgErr.code === '23505') {
      throw new AppError(
        409,
        'CONFLICT',
        'Un compte existe déjà avec cette adresse e-mail.'
      );
    }
    throw error;
  }

  const session = await getSessionContextFromToken(rawToken);
  if (!session) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      'Impossible de charger la session créée.'
    );
  }

  return { rawToken, session };
}

export async function registerPartnerWithEstablishment(
  input: RegisterPartnerInput,
  meta: RequestMetadata = {}
): Promise<{ rawToken: string; session: AuthenticatedSession }> {
  const passwordHash = await hashPassword(input.password);
  const userId = crypto.randomUUID();
  const establishmentId = crypto.randomUUID();
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = computeSessionExpiry();
  const baseSlug = slugifyEstablishmentName(input.establishmentName);

  const attemptCreate = async (slug: string) => {
    await withOnboardingContext(establishmentId, userId, async (tx) => {
      await tx.insert(users).values({
        id: userId,
        email: input.email,
        fullName: input.fullName,
        phone: input.phone ?? null,
        passwordHash,
        isPlatformAdmin: false,
      });

      await tx.insert(establishments).values({
        id: establishmentId,
        slug,
        name: input.establishmentName,
        type: input.establishmentType,
        plan: 'essentiel',
        status: 'draft',
        city: input.city,
        country: input.country,
        email: input.email,
        phone: input.phone ?? null,
        defaultLocale: 'fr',
      });

      const [membership] = await tx
        .insert(establishmentMembers)
        .values({
          establishmentId,
          userId,
          role: 'owner',
          isActive: true,
        })
        .returning({ id: establishmentMembers.id });

      await tx.insert(sessions).values({
        userId,
        tokenHash,
        activeEstablishmentId: establishmentId,
        expiresAt,
        userAgent: meta.userAgent?.slice(0, 300),
        ipAddress: meta.ipAddress?.slice(0, 64),
      });

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId: userId,
        action: 'establishment.created',
        targetType: 'establishment',
        targetId: establishmentId,
        metadataJson: {
          slug,
          ownerMembershipId: membership?.id ?? null,
        },
      });
    });
  };

  try {
    await attemptCreate(baseSlug);
  } catch (error) {
    const pgErr = getPgConstraintAndCode(error);
    if (pgErr.code === '23505' && pgErr.constraint === 'users_email_unique') {
      throw new AppError(
        409,
        'CONFLICT',
        'Un compte existe déjà avec cette adresse e-mail.'
      );
    }
    if (
      pgErr.code === '23505' &&
      pgErr.constraint === 'establishments_slug_unique'
    ) {
      const suffix = crypto.randomBytes(2).toString('hex');
      try {
        await attemptCreate(`${baseSlug}-${suffix}`);
      } catch (retryError) {
        const retryPg = getPgConstraintAndCode(retryError);
        if (
          retryPg.code === '23505' &&
          retryPg.constraint === 'users_email_unique'
        ) {
          throw new AppError(
            409,
            'CONFLICT',
            'Un compte existe déjà avec cette adresse e-mail.'
          );
        }
        throw retryError;
      }
    } else {
      throw error;
    }
  }

  const session = await getSessionContextFromToken(rawToken);
  if (!session) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      'Impossible de charger la session créée.'
    );
  }

  return { rawToken, session };
}

export async function revokeSessionByToken(
  rawToken: string | undefined | null
): Promise<void> {
  if (!rawToken) {
    return;
  }
  const tokenHash = hashSessionToken(rawToken);
  await withAuthContext(async (tx) => {
    await tx.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  });
}

export async function switchSessionActiveEstablishment(
  sessionId: string,
  userId: string,
  establishmentId: string
): Promise<void> {
  await withAuthContext(async (tx) => {
    const rows = await tx
      .select({ id: establishmentMembers.id })
      .from(establishmentMembers)
      .where(
        and(
          eq(establishmentMembers.userId, userId),
          eq(establishmentMembers.establishmentId, establishmentId),
          eq(establishmentMembers.isActive, true)
        )
      )
      .limit(1);

    if (rows.length === 0) {
      throw new AppError(
        403,
        'FORBIDDEN',
        "Vous n'avez pas d'accès actif à cet établissement."
      );
    }

    await tx
      .update(sessions)
      .set({ activeEstablishmentId: establishmentId })
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));
  }, userId);
}

/**
 * Crée un nouvel établissement rattaché à un propriétaire disposant du forfait Groupe.
 */
export async function createAdditionalEstablishmentForOwner(
  userId: string,
  sessionId: string,
  input: CreateEstablishmentInput
): Promise<{ establishment: Establishment; membershipId: string }> {
  const ownedPlans = await withAuthContext(async (tx) => {
    return tx
      .select({
        establishmentId: establishments.id,
        plan: establishments.plan,
      })
      .from(establishmentMembers)
      .innerJoin(
        establishments,
        eq(establishmentMembers.establishmentId, establishments.id)
      )
      .where(
        and(
          eq(establishmentMembers.userId, userId),
          eq(establishmentMembers.role, 'owner'),
          eq(establishmentMembers.isActive, true)
        )
      );
  }, userId);

  const groupEntitlements = ownedPlans
    .map((row) => getPlanEntitlements(row.plan))
    .filter((def) => def.multiEstablishmentEnabled);

  if (groupEntitlements.length === 0) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "La création d'un nouvel établissement requiert un forfait Groupe actif sur au moins un de vos établissements."
    );
  }

  const maxEstablishments = Math.max(
    ...groupEntitlements.map((def) => def.maxEstablishments)
  );
  if (ownedPlans.length >= maxEstablishments) {
    throw new AppError(
      409,
      'CONFLICT',
      `Plafond maximal de ${maxEstablishments} établissements atteint pour ce forfait.`
    );
  }

  const establishmentId = crypto.randomUUID();
  const baseSlug = slugifyEstablishmentName(input.establishmentName);
  const entitlements = getPlanEntitlements('groupe');
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 3600_000);

  const attemptCreate = async (slug: string) => {
    return withOnboardingContext(establishmentId, userId, async (tx) => {
      const [created] = await tx
        .insert(establishments)
        .values({
          id: establishmentId,
          slug,
          name: input.establishmentName,
          type: input.establishmentType,
          plan: 'groupe',
          status: 'draft',
          description: input.description ?? null,
          city: input.city,
          country: input.country,
          phone: input.phone ?? null,
          email: input.email ?? null,
          defaultLocale: 'fr',
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          "Impossible de créer l'établissement."
        );
      }

      await tx.insert(subscriptions).values({
        establishmentId,
        plan: 'groupe',
        billingCycle: 'monthly',
        status: 'active',
        monthlyPriceMinor: entitlements.monthlyPriceMinor,
        currency: entitlements.currency,
        billingEmail: input.email ?? null,
        whiteLabelEnabled: entitlements.whiteLabelEnabled,
        publicApiEnabled: entitlements.publicApiEnabled,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      });

      const [membership] = await tx
        .insert(establishmentMembers)
        .values({
          establishmentId,
          userId,
          role: 'owner',
          isActive: true,
        })
        .returning({ id: establishmentMembers.id });

      await tx
        .update(sessions)
        .set({ activeEstablishmentId: establishmentId })
        .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId: userId,
        action: 'establishment.created',
        targetType: 'establishment',
        targetId: establishmentId,
        metadataJson: {
          slug,
          multiSiteOwner: true,
          ownerMembershipId: membership?.id ?? null,
        },
      });

      return {
        establishment: created,
        membershipId: membership?.id ?? '',
      };
    });
  };

  try {
    return await attemptCreate(baseSlug);
  } catch (error) {
    const pgErr = getPgConstraintAndCode(error);
    if (
      pgErr.code === '23505' &&
      pgErr.constraint === 'establishments_slug_unique'
    ) {
      const suffix = crypto.randomBytes(2).toString('hex');
      return attemptCreate(`${baseSlug}-${suffix}`);
    }
    throw error;
  }
}

export async function listEstablishmentMembers(
  establishmentId: string
): Promise<EstablishmentMemberView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    return tx
      .select({
        membershipId: establishmentMembers.id,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        role: establishmentMembers.role,
        isActive: establishmentMembers.isActive,
        createdAt: establishmentMembers.createdAt,
      })
      .from(establishmentMembers)
      .innerJoin(users, eq(establishmentMembers.userId, users.id))
      .where(eq(establishmentMembers.establishmentId, establishmentId))
      .orderBy(establishmentMembers.createdAt);
  });
}

export async function addEstablishmentMember(
  establishmentId: string,
  actorUserId: string,
  actorRole: MemberRole,
  input: AddMemberInput
): Promise<EstablishmentMemberView> {
  if (!hasPermission(actorRole, 'members:manage_staff')) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous n'êtes pas autorisé à gérer les membres de cet établissement."
    );
  }
  if (
    (input.role === 'owner' || input.role === 'manager') &&
    !hasPermission(actorRole, 'members:manage_managers')
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Seul un propriétaire peut attribuer le rôle de propriétaire ou gérant.'
    );
  }
  if (!canManageMemberRole(actorRole, input.role)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Hiérarchie insuffisante pour attribuer ce rôle.'
    );
  }

  const existingUser = await withAuthContext(async (tx) => {
    const rows = await tx
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
      })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);
    return rows[0] ?? null;
  });

  let passwordHash: string | undefined;
  if (!existingUser) {
    if (!input.fullName || !input.password) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Nom complet et mot de passe temporaire requis pour créer un nouvel utilisateur.'
      );
    }
    passwordHash = await hashPassword(input.password);
  }

  const targetUserId = existingUser?.id ?? crypto.randomUUID();

  try {
    return await withOnboardingContext(
      establishmentId,
      actorUserId,
      async (tx) => {
        if (!existingUser) {
          await tx.insert(users).values({
            id: targetUserId,
            email: input.email,
            fullName: input.fullName!,
            phone: input.phone ?? null,
            passwordHash: passwordHash!,
            isPlatformAdmin: false,
          });
        }

        const [membership] = await tx
          .insert(establishmentMembers)
          .values({
            establishmentId,
            userId: targetUserId,
            role: input.role,
            isActive: true,
            invitedByUserId: actorUserId,
          })
          .returning({
            membershipId: establishmentMembers.id,
            role: establishmentMembers.role,
            isActive: establishmentMembers.isActive,
            createdAt: establishmentMembers.createdAt,
          });

        if (!membership) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            "Échec lors de l'ajout du membre."
          );
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'member.added',
          targetType: 'establishment_member',
          targetId: membership.membershipId,
          metadataJson: {
            targetUserId,
            role: input.role,
          },
        });

        return {
          membershipId: membership.membershipId,
          userId: targetUserId,
          email: existingUser?.email ?? input.email,
          fullName: existingUser?.fullName ?? input.fullName!,
          phone: existingUser?.phone ?? input.phone ?? null,
          role: membership.role,
          isActive: membership.isActive,
          createdAt: membership.createdAt,
        };
      }
    );
  } catch (error) {
    const pgErr = getPgConstraintAndCode(error);
    if (pgErr.code === '23505') {
      throw new AppError(
        409,
        'CONFLICT',
        'Cet utilisateur est déjà membre de cet établissement.'
      );
    }
    throw error;
  }
}

export async function updateEstablishmentMember(
  establishmentId: string,
  actorUserId: string,
  actorRole: MemberRole,
  membershipId: string,
  patch: UpdateMemberInput
): Promise<EstablishmentMemberView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const targetRows = await tx
        .select({
          membershipId: establishmentMembers.id,
          userId: establishmentMembers.userId,
          role: establishmentMembers.role,
          isActive: establishmentMembers.isActive,
          createdAt: establishmentMembers.createdAt,
          email: users.email,
          fullName: users.fullName,
          phone: users.phone,
        })
        .from(establishmentMembers)
        .innerJoin(users, eq(establishmentMembers.userId, users.id))
        .where(
          and(
            eq(establishmentMembers.id, membershipId),
            eq(establishmentMembers.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const target = targetRows[0];
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Membre introuvable.');
      }

      if (!canManageMemberRole(actorRole, target.role)) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Vous ne pouvez pas modifier un membre de rang égal ou supérieur.'
        );
      }

      if (patch.role && !canManageMemberRole(actorRole, patch.role)) {
        throw new AppError(
          403,
          'FORBIDDEN',
          "Vous ne pouvez pas promouvoir un membre à un rôle que vous ne gérez pas."
        );
      }

      const willLoseOwnerRole =
        target.role === 'owner' &&
        target.isActive &&
        ((patch.role !== undefined && patch.role !== 'owner') ||
          patch.isActive === false);

      if (willLoseOwnerRole) {
        const [ownersCount] = await tx
          .select({ value: count() })
          .from(establishmentMembers)
          .where(
            and(
              eq(establishmentMembers.establishmentId, establishmentId),
              eq(establishmentMembers.role, 'owner'),
              eq(establishmentMembers.isActive, true)
            )
          );
        if (Number(ownersCount?.value ?? 0) <= 1) {
          throw new AppError(
            409,
            'CONFLICT',
            'Impossible de rétrograder ou désactiver le dernier propriétaire actif.'
          );
        }
      }

      const nextRole = patch.role ?? target.role;
      const nextActive = patch.isActive ?? target.isActive;

      await tx
        .update(establishmentMembers)
        .set({ role: nextRole, isActive: nextActive })
        .where(
          and(
            eq(establishmentMembers.id, membershipId),
            eq(establishmentMembers.establishmentId, establishmentId)
          )
        );

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'member.updated',
        targetType: 'establishment_member',
        targetId: membershipId,
        metadataJson: {
          previousRole: target.role,
          nextRole,
          previousActive: target.isActive,
          nextActive,
        },
      });

      return {
        membershipId: target.membershipId,
        userId: target.userId,
        email: target.email,
        fullName: target.fullName,
        phone: target.phone,
        role: nextRole,
        isActive: nextActive,
        createdAt: target.createdAt,
      };
    },
    { userId: actorUserId }
  );
}

export async function removeEstablishmentMember(
  establishmentId: string,
  actorUserId: string,
  actorRole: MemberRole,
  membershipId: string
): Promise<void> {
  await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const targetRows = await tx
        .select({
          membershipId: establishmentMembers.id,
          userId: establishmentMembers.userId,
          role: establishmentMembers.role,
          isActive: establishmentMembers.isActive,
        })
        .from(establishmentMembers)
        .where(
          and(
            eq(establishmentMembers.id, membershipId),
            eq(establishmentMembers.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const target = targetRows[0];
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Membre introuvable.');
      }

      if (!canManageMemberRole(actorRole, target.role)) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Vous ne pouvez pas retirer un membre de rang égal ou supérieur.'
        );
      }

      if (target.role === 'owner' && target.isActive) {
        const [ownersCount] = await tx
          .select({ value: count() })
          .from(establishmentMembers)
          .where(
            and(
              eq(establishmentMembers.establishmentId, establishmentId),
              eq(establishmentMembers.role, 'owner'),
              eq(establishmentMembers.isActive, true)
            )
          );
        if (Number(ownersCount?.value ?? 0) <= 1) {
          throw new AppError(
            409,
            'CONFLICT',
            'Impossible de retirer le dernier propriétaire actif.'
          );
        }
      }

      await tx
        .delete(establishmentMembers)
        .where(
          and(
            eq(establishmentMembers.id, membershipId),
            eq(establishmentMembers.establishmentId, establishmentId)
          )
        );

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'member.removed',
        targetType: 'establishment_member',
        targetId: membershipId,
        metadataJson: {
          removedUserId: target.userId,
          removedRole: target.role,
        },
      });
    },
    { userId: actorUserId }
  );
}

export async function updateUserOwnProfile(
  userId: string,
  input: UpdateOwnProfileInput
): Promise<{
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
}> {
  return withAuthContext(async (tx) => {
    const [updated] = await tx
      .update(users)
      .set({
        fullName: input.fullName,
        phone: input.phone ?? null,
      })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
      });

    if (!updated) {
      throw new AppError(404, 'NOT_FOUND', 'Profil utilisateur introuvable.');
    }

    return updated;
  }, userId);
}

export function getPermissionsSummary(role: MemberRole) {
  return getPermissionsForRole(role);
}

