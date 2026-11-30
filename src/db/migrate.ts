import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { getAdminDatabaseUrl } from './env';

export async function runMigrations(): Promise<void> {
  const adminUrl = getAdminDatabaseUrl();
  const sqlClient = postgres(adminUrl, { max: 1, onnotice: () => {} });

  try {
    const db = drizzle(sqlClient);
    const migrationsFolder = path.resolve(process.cwd(), 'drizzle');

    if (fs.existsSync(migrationsFolder)) {
      await migrate(db, { migrationsFolder });
    }

    const rlsPath = path.resolve(process.cwd(), 'src/db/sql/rls.sql');
    const rlsSql = fs.readFileSync(rlsPath, 'utf8');
    await sqlClient.unsafe(rlsSql);
  } finally {
    await sqlClient.end({ timeout: 5 });
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  runMigrations()
    .then(() => {
      console.log('Migrations et politiques RLS appliquées avec succès.');
    })
    .catch((error: unknown) => {
      console.error('Échec de la migration :', error);
      process.exitCode = 1;
    });
}

