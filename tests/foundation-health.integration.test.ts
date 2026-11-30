import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getHealth } from '@/app/api/health/route';
import { closeDbConnections } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { getFoundationSnapshot } from '@/db/repositories/foundation';
import { runSeed } from '@/db/seed';

describe('Couche fondation et route /api/health', () => {
  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await closeDbConnections();
  });

  it('retourne uniquement les établissements actifs et visites publiées dans getFoundationSnapshot', async () => {
    const snapshot = await getFoundationSnapshot();

    expect(snapshot.dbHealthy).toBe(true);
    expect(snapshot.rlsEnforcedTablesCount).toBe(31);
    expect(snapshot.unscopedAccessibleToursCount).toBe(0);
    expect(snapshot.publicEstablishments).toHaveLength(2);
    expect(snapshot.publishedToursCount).toBe(2);

    const allTourSlugs = snapshot.publicEstablishments.flatMap((est) =>
      est.tours.map((tour) => tour.slug)
    );
    expect(allTourSlugs).toContain('atrium-et-suites');
    expect(allTourSlugs).toContain('salle-et-terrasse');
    expect(allTourSlugs).not.toContain('spa-piscine-brouillon');
  });

  it('retourne 200 OK avec le statut RLS sur GET /api/health', async () => {
    const response = await getHealth();
    expect(response.status).toBe(200);

    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toEqual({
      status: 'ok',
      database: 'connected',
      rlsEnforcedTables: 31,
      unscopedAccessibleTours: 0,
      publicEstablishments: 2,
      publishedTours: 2,
    });
  });
});

