import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, type DatabaseTransaction } from './index';

const uuidSchema = z.string().uuid();

export interface EstablishmentContextOptions {
  userId?: string;
  isPlatformAdmin?: boolean;
}

/**
 * Exécute une unité de travail dans une transaction PostgreSQL isolée
 * sur un seul établissement via `set_config(..., true)` (portée locale).
 */
export async function withEstablishmentContext<T>(
  establishmentId: string,
  fn: (tx: DatabaseTransaction) => Promise<T>,
  options: EstablishmentContextOptions = {}
): Promise<T> {
  const validEstablishmentId = uuidSchema.parse(establishmentId);
  const validUserId = options.userId ? uuidSchema.parse(options.userId) : '';
  const isAdmin = options.isPlatformAdmin ? 'true' : 'false';

  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT
        set_config('app.current_establishment_id', ${validEstablishmentId}, true),
        set_config('app.current_user_id', ${validUserId}, true),
        set_config('app.is_platform_admin', ${isAdmin}, true),
        set_config('app.public_read', 'false', true),
        set_config('app.auth_lookup', 'false', true)`
    );
    return fn(tx);
  });
}

/**
 * Contexte de lecture publique : n'autorise que les établissements actifs
 * et les visites publiées (`is_published = true`), ainsi que la création
 * de demandes de capture publiques (`establishment_id IS NULL`).
 */
export async function withPublicReadContext<T>(
  fn: (tx: DatabaseTransaction) => Promise<T>,
  userId?: string
): Promise<T> {
  const validUserId = userId ? uuidSchema.parse(userId) : '';

  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT
        set_config('app.current_establishment_id', '', true),
        set_config('app.current_user_id', ${validUserId}, true),
        set_config('app.is_platform_admin', 'false', true),
        set_config('app.public_read', 'true', true),
        set_config('app.auth_lookup', 'false', true)`
    );
    return fn(tx);
  });
}

/**
 * Contexte réservé aux opérations d'authentification (connexion, session,
 * résolution d'adhésion d'un utilisateur).
 */
export async function withAuthContext<T>(
  fn: (tx: DatabaseTransaction) => Promise<T>,
  userId?: string
): Promise<T> {
  const validUserId = userId ? uuidSchema.parse(userId) : '';

  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT
        set_config('app.current_establishment_id', '', true),
        set_config('app.current_user_id', ${validUserId}, true),
        set_config('app.is_platform_admin', 'false', true),
        set_config('app.public_read', 'false', true),
        set_config('app.auth_lookup', 'true', true)`
    );
    return fn(tx);
  });
}

/**
 * Contexte réservé à l'inscription partenaire (création atomique utilisateur +
 * établissement + rôle propriétaire + session) et à l'ajout atomique de membre.
 */
export async function withOnboardingContext<T>(
  establishmentId: string,
  userId: string,
  fn: (tx: DatabaseTransaction) => Promise<T>
): Promise<T> {
  const validEstablishmentId = uuidSchema.parse(establishmentId);
  const validUserId = uuidSchema.parse(userId);

  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT
        set_config('app.current_establishment_id', ${validEstablishmentId}, true),
        set_config('app.current_user_id', ${validUserId}, true),
        set_config('app.is_platform_admin', 'false', true),
        set_config('app.public_read', 'false', true),
        set_config('app.auth_lookup', 'true', true)`
    );
    return fn(tx);
  });
}

/**
 * Contexte d'administration plateforme (tri des demandes de capture, support).
 */
export async function withPlatformAdminContext<T>(
  adminUserId: string,
  fn: (tx: DatabaseTransaction) => Promise<T>
): Promise<T> {
  const validUserId = uuidSchema.parse(adminUserId);

  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT
        set_config('app.current_establishment_id', '', true),
        set_config('app.current_user_id', ${validUserId}, true),
        set_config('app.is_platform_admin', 'true', true),
        set_config('app.public_read', 'false', true),
        set_config('app.auth_lookup', 'false', true)`
    );
    return fn(tx);
  });
}

