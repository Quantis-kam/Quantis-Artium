import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { closeDbConnections, getAdminDb, getDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import {
  auditLogs,
  captureRequests,
  establishmentMembers,
  establishments,
  hotspots,
  scenes,
  tours,
} from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const record = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof record.code === 'string') {
    return record.code;
  }
  if (record.cause && typeof record.cause.code === 'string') {
    return record.cause.code;
  }
  return undefined;
}

describe('Isolation multi-établissements PostgreSQL (RLS & clés composites)', () => {
  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await closeDbConnections();
  });

  it('refuse toute lecture par défaut sans contexte d’établissement (fail-closed)', async () => {
    const db = getDb();

    const [estRows, tourRows, sceneRows, hotspotRows, memberRows, auditRows] =
      await Promise.all([
        db.select().from(establishments),
        db.select().from(tours),
        db.select().from(scenes),
        db.select().from(hotspots),
        db.select().from(establishmentMembers),
        db.select().from(auditLogs),
      ]);

    expect(estRows).toHaveLength(0);
    expect(tourRows).toHaveLength(0);
    expect(sceneRows).toHaveLength(0);
    expect(hotspotRows).toHaveLength(0);
    expect(memberRows).toHaveLength(0);
    expect(auditRows).toHaveLength(0);
  });

  it('isole strictement la lecture entre deux établissements distincts', async () => {
    const palmierData = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => {
        const est = await tx.select().from(establishments);
        const estTours = await tx.select().from(tours);
        const estScenes = await tx.select().from(scenes);
        const estHotspots = await tx.select().from(hotspots);
        const estMembers = await tx.select().from(establishmentMembers);
        return { est, estTours, estScenes, estHotspots, estMembers };
      }
    );

    expect(palmierData.est).toHaveLength(1);
    expect(palmierData.est[0]?.id).toBe(SEED_IDS.establishments.palmier);
    expect(palmierData.estTours).toHaveLength(2);
    expect(
      palmierData.estTours.every(
        (t) => t.establishmentId === SEED_IDS.establishments.palmier
      )
    ).toBe(true);
    expect(palmierData.estScenes).toHaveLength(3);
    expect(palmierData.estHotspots).toHaveLength(3);
    expect(palmierData.estMembers).toHaveLength(4);

    const escaleData = await withEstablishmentContext(
      SEED_IDS.establishments.escale,
      async (tx) => {
        const est = await tx.select().from(establishments);
        const estTours = await tx.select().from(tours);
        const estScenes = await tx.select().from(scenes);
        const estHotspots = await tx.select().from(hotspots);
        const estMembers = await tx.select().from(establishmentMembers);
        return { est, estTours, estScenes, estHotspots, estMembers };
      }
    );

    expect(escaleData.est).toHaveLength(1);
    expect(escaleData.est[0]?.id).toBe(SEED_IDS.establishments.escale);
    expect(escaleData.estTours).toHaveLength(1);
    expect(escaleData.estScenes).toHaveLength(2);
    expect(escaleData.estHotspots).toHaveLength(1);
    expect(escaleData.estMembers).toHaveLength(1);
  });

  it('ne laisse aucune fuite de contexte GUC sur le pool après la transaction', async () => {
    await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => {
        const rows = await tx.select().from(tours);
        expect(rows.length).toBeGreaterThan(0);
      }
    );

    const afterRows = await getDb().select().from(tours);
    expect(afterRows).toHaveLength(0);
  });

  it('bloque toute modification ou suppression inter-établissements via RLS', async () => {
    await withEstablishmentContext(
      SEED_IDS.establishments.escale,
      async (tx) => {
        const updated = await tx
          .update(tours)
          .set({ title: 'Tentative pirate' })
          .where(eq(tours.id, SEED_IDS.tours.palmierPublished))
          .returning({ id: tours.id });

        expect(updated).toHaveLength(0);

        const deleted = await tx
          .delete(tours)
          .where(eq(tours.id, SEED_IDS.tours.palmierPublished))
          .returning({ id: tours.id });

        expect(deleted).toHaveLength(0);
      }
    );
  });

  it('rejette une insertion ciblant un autre établissement avec erreur RLS (42501)', async () => {
    let caught: unknown;
    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.escale,
        async (tx) => {
          await tx.insert(tours).values({
            establishmentId: SEED_IDS.establishments.palmier,
            slug: 'intrusion-cross-tenant',
            title: 'Intrusion',
            qrCodeSlug: 'intrusion-qr',
          });
        }
      );
    } catch (error) {
      caught = error;
    }

    expect(getPgErrorCode(caught)).toBe('42501');
  });

  it('empêche de relier un hotspot à une scène d’un autre établissement (FK composite 23503)', async () => {
    const { db: adminDb } = getAdminDb();
    let caught: unknown;

    try {
      await adminDb.insert(hotspots).values({
        establishmentId: SEED_IDS.establishments.palmier,
        sceneId: SEED_IDS.scenes.palmierLobby,
        targetSceneId: SEED_IDS.scenes.escaleDining,
        kind: 'navigation',
        label: 'Lien inter-établissement interdit',
        yaw: 0.2,
        pitch: 0,
      });
    } catch (error) {
      caught = error;
    }

    expect(getPgErrorCode(caught)).toBe('23503');
  });

  it('empêche un hotspot de navigation de pointer sur sa propre scène (CHECK 23514)', async () => {
    let caught: unknown;

    try {
      await withEstablishmentContext(
        SEED_IDS.establishments.palmier,
        async (tx) => {
          await tx.insert(hotspots).values({
            establishmentId: SEED_IDS.establishments.palmier,
            sceneId: SEED_IDS.scenes.palmierLobby,
            targetSceneId: SEED_IDS.scenes.palmierLobby,
            kind: 'navigation',
            label: 'Boucle interdite',
            yaw: 0,
            pitch: 0,
          });
        }
      );
    } catch (error) {
      caught = error;
    }

    expect(getPgErrorCode(caught)).toBe('23514');
  });

  it('n’expose que les visites publiées des établissements actifs en lecture publique', async () => {
    const publicSnapshot = await withPublicReadContext(async (tx) => {
      const publicEst = await tx.select().from(establishments);
      const publicTours = await tx.select().from(tours);
      const publicScenes = await tx.select().from(scenes);
      const publicHotspots = await tx.select().from(hotspots);
      return { publicEst, publicTours, publicScenes, publicHotspots };
    });

    expect(publicSnapshot.publicEst).toHaveLength(2);
    expect(publicSnapshot.publicTours.every((t) => t.isPublished)).toBe(true);
    expect(
      publicSnapshot.publicTours.some(
        (t) => t.id === SEED_IDS.tours.palmierDraft
      )
    ).toBe(false);
    expect(
      publicSnapshot.publicScenes.some(
        (s) => s.id === SEED_IDS.scenes.palmierPoolDraft
      )
    ).toBe(false);
    expect(publicSnapshot.publicHotspots).toHaveLength(4);
  });

  it('autorise le dépôt public de demande de capture sans exposer les demandes existantes', async () => {
    const existingPublicRead = await withPublicReadContext(async (tx) => {
      return tx.select().from(captureRequests);
    });
    expect(existingPublicRead).toHaveLength(0);

    const requestId = crypto.randomUUID();
    try {
      await withPublicReadContext(async (tx) => {
        await tx.insert(captureRequests).values({
          id: requestId,
          establishmentId: null,
          requesterUserId: null,
          establishmentName: 'Hôtel Test San-Pedro',
          establishmentType: 'hotel',
          city: 'San-Pedro',
          contactName: 'Jean Kouassi',
          contactPhone: '+225 07 11 22 33 44',
        });
      });

      // Même après insertion, la lecture publique reste fermée (aucune fuite PII)
      const afterPublicRead = await withPublicReadContext(async (tx) => {
        return tx.select().from(captureRequests);
      });
      expect(afterPublicRead).toHaveLength(0);

      // L'administrateur plateforme voit bien la demande enregistrée
      const { db: adminDb } = getAdminDb();
      const adminRows = await adminDb
        .select()
        .from(captureRequests)
        .where(eq(captureRequests.id, requestId));
      expect(adminRows).toHaveLength(1);
    } finally {
      const { db: adminDb } = getAdminDb();
      await adminDb
        .delete(captureRequests)
        .where(eq(captureRequests.id, requestId));
    }
  });
});
