import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDbConnections, getAdminDb } from '@/db/index';
import {
  getPublicEstablishmentProfileBySlug,
  searchPublicEstablishments,
} from '@/db/repositories/directory';
import {
  countEstablishmentSpatialSummary,
  createImmersiveSpace,
  getPublicImmersiveSpaceBySlug,
} from '@/db/repositories/spatial';
import { runMigrations } from '@/db/migrate';
import { immersiveSpaces } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { getPublic3DSpacePath, getPublicBookingPath } from '@/lib/qr';
import { serializeImmersiveSpaceDetail } from '@/lib/spatial/serialize';

describe('Phase 5 Module 5.2 — Studio 3D, annuaire grand public & sélecteur visuel de réservation', () => {
  const createdSpaceIds: string[] = [];

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    if (createdSpaceIds.length > 0) {
      const { db } = getAdminDb();
      for (const id of createdSpaceIds) {
        await db.delete(immersiveSpaces).where(eq(immersiveSpaces.id, id));
      }
    }
    await closeDbConnections();
  });

  it('construit les URL publiques 3D et réservation pré-sélectionnée avec encodage sûr', () => {
    expect(
      getPublic3DSpacePath('hotel-le-palmier-dor', 'plan-3d-atrium-suites')
    ).toBe('/3d/hotel-le-palmier-dor/plan-3d-atrium-suites');

    expect(getPublicBookingPath('hotel-le-palmier-dor')).toBe(
      '/reserver/hotel-le-palmier-dor'
    );
    expect(
      getPublicBookingPath(
        'hotel-le-palmier-dor',
        SEED_IDS.resources.palmierSuitePres
      )
    ).toBe(
      `/reserver/hotel-le-palmier-dor?resourceId=${encodeURIComponent(SEED_IDS.resources.palmierSuitePres)}`
    );
  });

  it('retourne les badges 3D Niveau 2 & 3 dans l’annuaire et la fiche établissement sans exposer les brouillons', async () => {
    const draftSpace = await createImmersiveSpace(
      SEED_IDS.establishments.palmier,
      SEED_IDS.users.palmierManager,
      {
        title: 'Brouillon Mezzanine Invisible',
        description: null,
        level: 'model_3d',
        sortOrder: 99,
      }
    );
    createdSpaceIds.push(draftSpace.id);

    const [directory, profile, hiddenPublic] = await Promise.all([
      searchPublicEstablishments({}),
      getPublicEstablishmentProfileBySlug('hotel-le-palmier-dor'),
      getPublicImmersiveSpaceBySlug('hotel-le-palmier-dor', draftSpace.slug),
    ]);

    const palmierCard = directory.establishments.find(
      (e) => e.slug === 'hotel-le-palmier-dor'
    );
    const escaleCard = directory.establishments.find(
      (e) => e.slug === 'restaurant-lescale-lagune'
    );

    expect(palmierCard?.published3dSpacesCount).toBe(1);
    expect(palmierCard?.primary3dSpace?.level).toBe('model_3d');
    expect(palmierCard?.primary3dSpace?.slug).toBe('plan-3d-atrium-suites');

    expect(escaleCard?.published3dSpacesCount).toBe(1);
    expect(escaleCard?.primary3dSpace?.level).toBe('scan_3d');
    expect(escaleCard?.primary3dSpace?.slug).toBe('scan-3d-terrasse-ocean');

    expect(profile?.immersiveSpaces).toHaveLength(1);
    expect(
      profile?.immersiveSpaces.some((s) => s.space.slug === draftSpace.slug)
    ).toBe(false);
    expect(hiddenPublic).toBeNull();

    const workspaceSummary = await countEstablishmentSpatialSummary(
      SEED_IDS.establishments.palmier
    );
    expect(workspaceSummary.totalSpacesCount).toBeGreaterThanOrEqual(2);
    expect(workspaceSummary.publishedSpacesCount).toBe(1);
    expect(workspaceSummary.totalPinsCount).toBeGreaterThanOrEqual(4);
  });

  it('sérialise proprement un espace 3D et ses repères liés pour les pages Client Components', async () => {
    const detail = await getPublicImmersiveSpaceBySlug(
      'hotel-le-palmier-dor',
      'plan-3d-atrium-suites'
    );
    expect(detail).not.toBeNull();

    const serialized = serializeImmersiveSpaceDetail(detail!);
    expect(serialized.space.title).toBe('Plan 3D Atrium & Suites');
    expect(serialized.pins).toHaveLength(4);
    expect(
      serialized.pins.some(
        (p) => p.resourceId === SEED_IDS.resources.palmierSuitePres
      )
    ).toBe(true);
  });
});
