import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env.DATABASE_ADMIN_URL ??
      'postgresql://quantis_owner@127.0.0.1:54322/quantis_atrium',
  },
  strict: true,
  verbose: true,
});

