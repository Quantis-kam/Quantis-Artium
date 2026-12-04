import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import { getAdminDatabaseUrl, getDatabaseUrl, getPoolOptions } from './env';
import * as schema from './schema';

export type AppDatabase = PostgresJsDatabase<typeof schema>;
export type DatabaseTransaction = Parameters<
  Parameters<AppDatabase['transaction']>[0]
>[0];

interface GlobalDbCache {
  appSql?: Sql;
  appDb?: AppDatabase;
  adminSql?: Sql;
  adminDb?: AppDatabase;
}

const globalForDb = globalThis as unknown as {
  __quantisDbCache?: GlobalDbCache;
};

function getCache(): GlobalDbCache {
  if (!globalForDb.__quantisDbCache) {
    globalForDb.__quantisDbCache = {};
  }
  return globalForDb.__quantisDbCache;
}

export function getSqlClient(): Sql {
  const cache = getCache();
  if (!cache.appSql) {
    const pool = getPoolOptions();
    cache.appSql = postgres(getDatabaseUrl(), {
      max: pool.max,
      prepare: pool.prepare,
      idle_timeout: 20,
      connect_timeout: 10,
      onnotice: () => {},
    });
  }
  return cache.appSql;
}

export function getDb(): AppDatabase {
  const cache = getCache();
  if (!cache.appDb) {
    cache.appDb = drizzle(getSqlClient(), { schema });
  }
  return cache.appDb;
}

export function getAdminDb(): { db: AppDatabase; sql: Sql } {
  const cache = getCache();
  if (!cache.adminSql) {
    cache.adminSql = postgres(getAdminDatabaseUrl(), {
      max: 3,
      idle_timeout: 10,
      connect_timeout: 10,
      onnotice: () => {},
    });
  }
  if (!cache.adminDb) {
    cache.adminDb = drizzle(cache.adminSql, { schema });
  }
  return { db: cache.adminDb, sql: cache.adminSql };
}

export async function closeDbConnections(): Promise<void> {
  const cache = getCache();
  if (cache.appSql) {
    await cache.appSql.end({ timeout: 5 });
    cache.appSql = undefined;
    cache.appDb = undefined;
  }
  if (cache.adminSql) {
    await cache.adminSql.end({ timeout: 5 });
    cache.adminSql = undefined;
    cache.adminDb = undefined;
  }
}

export { schema };

