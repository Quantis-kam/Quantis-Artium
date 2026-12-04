import fs from 'node:fs';
import path from 'node:path';

let envLoaded = false;

export function loadLocalEnvOnce(): void {
  if (envLoaded) {
    return;
  }
  envLoaded = true;

  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) {
    return;
  }

  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

function requireInProduction(name: string): void {
  if (process.env.NODE_ENV === 'production' && !process.env[name]) {
    throw new Error(`Variable d'environnement manquante : ${name}`);
  }
}

export function getDatabaseUrl(): string {
  loadLocalEnvOnce();
  requireInProduction('DATABASE_URL');
  return (
    process.env.DATABASE_URL ??
    'postgresql://quantis_app:quantis_app_dev@127.0.0.1:54322/quantis_atrium'
  );
}

export function getAdminDatabaseUrl(): string {
  loadLocalEnvOnce();
  requireInProduction('DATABASE_ADMIN_URL');
  return (
    process.env.DATABASE_ADMIN_URL ??
    'postgresql://quantis_owner@127.0.0.1:54322/quantis_atrium'
  );
}


/**
 * Réglages du pool de connexions. Sur Vercel (fonctions serverless), chaque
 * instance garde peu de connexions et passe par le pooler de la base
 * (PgBouncer en mode transaction), qui n'accepte pas les requêtes préparées.
 * Le contexte RLS reste correct : il est posé par set_config(..., true),
 * donc limité à la transaction.
 */
export function getPoolOptions(): { max: number; prepare: boolean } {
  loadLocalEnvOnce();
  const onVercel = Boolean(process.env.VERCEL);
  const max = Number.parseInt(process.env.DATABASE_POOL_MAX ?? '', 10);
  const prepareEnv = process.env.DATABASE_PREPARED_STATEMENTS;
  return {
    max: Number.isFinite(max) && max > 0 ? max : onVercel ? 3 : 10,
    prepare: prepareEnv ? prepareEnv === 'true' : !onVercel,
  };
}

/**
 * Temps réel entre instances. REALTIME_DRIVER = 'postgres' (LISTEN/NOTIFY,
 * par défaut sur Vercel) ou 'memory' (un seul processus, par défaut en local).
 * LISTEN exige une connexion directe : DATABASE_REALTIME_URL doit viser l'hôte
 * sans pooler (sinon DATABASE_URL est utilisée).
 */
export function getRealtimeOptions(): { driver: 'postgres' | 'memory'; listenUrl: string } {
  loadLocalEnvOnce();
  const configured = process.env.REALTIME_DRIVER?.trim().toLowerCase();
  const driver =
    configured === 'postgres' || configured === 'memory'
      ? configured
      : process.env.VERCEL
        ? 'postgres'
        : 'memory';
  return {
    driver,
    listenUrl: process.env.DATABASE_REALTIME_URL?.trim() || getDatabaseUrl(),
  };
}
