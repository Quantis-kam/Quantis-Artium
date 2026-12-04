/**
 * Prépare une base PostgreSQL hébergée (Neon, Supabase…) pour la production.
 *
 *   DATABASE_ADMIN_URL=… APP_DB_PASSWORD=… npx tsx scripts/setup-remote-db.ts [--seed] [--showcase]
 *
 * 1. crée (ou met à jour) le rôle applicatif quantis_app, sans BYPASSRLS ;
 * 2. applique les migrations et les politiques RLS (qui donnent ses droits au rôle) ;
 * 3. --seed : données de démonstration de base (comptes démo, SEED_DEMO_PASSWORD) ;
 * 4. --showcase : démos Atrium Lodge / Atrium Grill (photos envoyées vers le stockage configuré).
 *
 * L'application doit ensuite se connecter avec DATABASE_URL = quantis_app.
 */
import postgres from 'postgres';
import { getAdminDatabaseUrl } from '../src/db/env';

const APP_ROLE = 'quantis_app';

async function main(): Promise<void> {
  const password = process.env.APP_DB_PASSWORD;
  if (!password || password.length < 16) {
    throw new Error('APP_DB_PASSWORD doit contenir au moins 16 caractères.');
  }
  const args = new Set(process.argv.slice(2));
  if ((args.has('--seed') || args.has('--showcase')) && !process.env.SEED_DEMO_PASSWORD) {
    throw new Error(
      'SEED_DEMO_PASSWORD est requis pour créer les comptes démo (sinon le mot de passe par défaut, public, serait utilisé).'
    );
  }

  const sql = postgres(getAdminDatabaseUrl(), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ exists: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${APP_ROLE}) AS exists`;
    const exists = rows[0]?.exists ?? false;
    const verb = exists ? 'ALTER' : 'CREATE';
    // Le mot de passe ne peut pas être paramétré dans CREATE ROLE : on l'échappe.
    const literal = `'${password.replace(/'/g, "''")}'`;
    await sql.unsafe(
      `${verb} ROLE ${APP_ROLE} WITH LOGIN PASSWORD ${literal} NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`
    );
    await sql.unsafe(`GRANT USAGE ON SCHEMA public TO ${APP_ROLE}`);
    await sql.unsafe(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_ROLE}`
    );
    await sql.unsafe(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${APP_ROLE}`
    );
    console.log(`Rôle ${APP_ROLE} ${exists ? 'mis à jour' : 'créé'}.`);
  } finally {
    await sql.end({ timeout: 5 });
  }

  const { runMigrations } = await import('../src/db/migrate');
  await runMigrations();
  console.log('Migrations et politiques RLS appliquées.');

  if (args.has('--seed')) {
    const { runSeed } = await import('../src/db/seed');
    await runSeed();
    console.log('Données de démonstration de base insérées.');
  }
  if (args.has('--showcase')) {
    const { runShowcaseSeed } = await import('../src/db/seed-showcase');
    await runShowcaseSeed();
    console.log('Démos Atrium Lodge et Atrium Grill prêtes.');
  }

  const { closeDbConnections } = await import('../src/db/index');
  await closeDbConnections();
}

main().catch((error: unknown) => {
  console.error('Échec de la préparation de la base :', error);
  process.exitCode = 1;
});
