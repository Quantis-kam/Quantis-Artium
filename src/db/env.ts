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

export function getDatabaseUrl(): string {
  loadLocalEnvOnce();
  return (
    process.env.DATABASE_URL ??
    'postgresql://quantis_app:quantis_app_dev@127.0.0.1:54322/quantis_atrium'
  );
}

export function getAdminDatabaseUrl(): string {
  loadLocalEnvOnce();
  return (
    process.env.DATABASE_ADMIN_URL ??
    'postgresql://quantis_owner@127.0.0.1:54322/quantis_atrium'
  );
}

