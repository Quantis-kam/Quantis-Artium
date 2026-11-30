import crypto from 'node:crypto';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { hashPassword } from '@/lib/auth/password';
import {
  generateSyntheticEquirectangularImage,
  processAndStorePanorama,
} from '@/lib/media/panorama-processor';
import {
  generateDemoBinaryGlbBuffer,
  generateDemoBinaryPlyScanBuffer,
} from '@/lib/spatial/asset-validator';
import { getStorageAdapter } from '@/lib/storage';
import { closeDbConnections, getAdminDb } from './index';
import {
  apiKeys,
  auditLogs,
  bookableResources,
  captureRequests,
  cashRegisterSessions,
  deliveryDrivers,
  deliveryZones,
  establishmentMembers,
  establishments,
  hotspots,
  immersiveSpaces,
  inventoryItems,
  inventoryMovements,
  loyaltyAccounts,
  loyaltyTransactions,
  menuCategories,
  menuItems,
  notificationLogs,
  orderItems,
  orders,
  paymentTransactions,
  reservations,
  reviews,
  scenes,
  spatialPins,
  staffShifts,
  subscriptions,
  tours,
  users,
} from './schema';

export const SEED_IDS = {
  establishments: {
    palmier: '11111111-1111-4111-8111-111111111101',
    escale: '22222222-2222-4222-8222-222222222202',
  },
  users: {
    palmierOwner: 'aaaa1111-1111-4111-8111-111111111101',
    palmierManager: 'aaaa1111-1111-4111-8111-111111111102',
    palmierStaff: 'aaaa1111-1111-4111-8111-111111111103',
    escaleOwner: 'bbbb2222-2222-4222-8222-222222222201',
    clientDemo: 'cccc3333-3333-4333-8333-333333333301',
  },
  tours: {
    palmierPublished: '1111aaaa-1111-4111-8111-111111111101',
    palmierDraft: '1111aaaa-1111-4111-8111-111111111102',
    escalePublished: '2222bbbb-2222-4222-8222-222222222201',
  },
  scenes: {
    palmierLobby: '1111bbbb-1111-4111-8111-111111111101',
    palmierSuite: '1111bbbb-1111-4111-8111-111111111102',
    palmierPoolDraft: '1111bbbb-1111-4111-8111-111111111103',
    escaleLounge: '2222cccc-2222-4222-8222-222222222201',
    escaleDining: '2222cccc-2222-4222-8222-222222222202',
  },
  hotspots: {
    palmierLobbyToSuite: '1111cccc-1111-4111-8111-111111111101',
    palmierSuiteToLobby: '1111cccc-1111-4111-8111-111111111102',
    palmierLobbyInfo: '1111cccc-1111-4111-8111-111111111103',
    escaleLoungeToDining: '2222dddd-2222-4222-8222-222222222201',
  },
  captureRequests: {
    villaHorizon: '3333eeee-3333-4333-8333-333333333301',
  },
  auditLogs: {
    palmierInit: '4444ffff-4444-4444-8444-444444444401',
  },
  menuCategories: {
    palmierDishes: '55551111-1111-4555-8555-111111111101',
    palmierDrinks: '55551111-1111-4555-8555-111111111102',
    escaleStarters: '66662222-2222-4666-8666-222222222201',
    escaleMains: '66662222-2222-4666-8666-222222222202',
  },
  menuItems: {
    palmierGarbaRoyal: '5555aaaa-1111-4555-8555-111111111101',
    palmierPouletBraise: '5555aaaa-1111-4555-8555-111111111102',
    palmierBissapFrais: '5555aaaa-1111-4555-8555-111111111103',
    escaleThieboudienne: '6666bbbb-2222-4666-8666-222222222201',
    escaleCevicheDorade: '6666bbbb-2222-4666-8666-222222222202',
  },
  resources: {
    palmierSuitePres: '77771111-1111-4777-8777-111111111101',
    palmierTableLagune: '77771111-1111-4777-8777-111111111102',
    palmierRoomDeluxe: '77771111-1111-4777-8777-111111111103',
    escaleTableMer: '88882222-2222-4888-8888-222222222201',
  },
  reservations: {
    palmierTableConfirmed: 'aaaa7777-1111-4777-8777-111111111101',
    palmierSuitePending: 'aaaa7777-1111-4777-8777-111111111102',
    escaleTableConfirmed: 'bbbb8888-2222-4888-8888-222222222201',
  },
  orders: {
    palmierDineInConfirmed: '99991111-1111-4999-8999-111111111101',
    palmierTakeawayPreparing: '99991111-1111-4999-8999-111111111102',
    escaleDineInConfirmed: '99992222-2222-4999-8999-222222222201',
  },
  orderItems: {
    palmierOrder1Line1: '9999aaaa-1111-4999-8999-111111111101',
    palmierOrder1Line2: '9999aaaa-1111-4999-8999-111111111102',
    palmierOrder2Line1: '9999aaaa-1111-4999-8999-111111111103',
    escaleOrder1Line1: '9999bbbb-2222-4999-8999-222222222201',
  },
  payments: {
    palmierOrder1Wave: 'cccc7777-1111-4ccc-8ccc-111111111101',
    escaleOrder1Orange: 'dddd8888-2222-4ddd-8ddd-222222222201',
  },
  notifications: {
    palmierOrder1Whatsapp: 'eeee7777-1111-4eee-8eee-111111111101',
    palmierRsv1Sms: 'eeee7777-1111-4eee-8eee-111111111102',
    escaleOrder1Sms: 'ffff8888-2222-4fff-8fff-222222222201',
  },
  reviews: {
    palmierStay5Star: 'aaaa9999-1111-4aaa-8aaa-111111111101',
    palmierDining4Star: 'aaaa9999-1111-4aaa-8aaa-111111111102',
    escaleDining5Star: 'bbbb9999-2222-4bbb-8bbb-222222222201',
  },
  deliveryZones: {
    palmierCocody: '1111aaaa-1111-4111-8111-111111111101',
    palmierPlateau: '1111aaaa-1111-4111-8111-111111111102',
    escaleAlmadies: '2222bbbb-2222-4222-8222-222222222201',
    escalePlateau: '2222bbbb-2222-4222-8222-222222222202',
  },
  deliveryDrivers: {
    palmierCourierStaff: '3333cccc-1111-4333-8333-111111111101',
    palmierCourierSekou: '3333cccc-1111-4333-8333-111111111102',
    escaleCourierCheikh: '4444dddd-2222-4444-8444-222222222201',
  },
  immersiveSpaces: {
    palmierFloorplan3d: '55553d00-1111-4555-8555-111111111101',
    escaleTerraceScan: '66663d00-2222-4666-8666-222222222201',
  },
  spatialPins: {
    palmierTableLagune: '55553d11-1111-4555-8555-111111111101',
    palmierRoomDeluxe: '55553d11-1111-4555-8555-111111111102',
    palmierSuitePres: '55553d11-1111-4555-8555-111111111103',
    palmierLoungeBar: '55553d11-1111-4555-8555-111111111104',
    escaleTableMer: '66663d22-2222-4666-8666-222222222201',
    escaleChefPass: '66663d22-2222-4666-8666-222222222202',
  },
  inventoryItems: {
    palmierAttieke: '77776100-1111-4777-8777-111111111101',
    palmierThonFrais: '77776100-1111-4777-8777-111111111102',
    palmierBissapFleurs: '77776100-1111-4777-8777-111111111103',
    palmierLingeSuite: '77776100-1111-4777-8777-111111111104',
    escaleRizBrise: '88886100-2222-4888-8888-222222222201',
    escaleDorade: '88886100-2222-4888-8888-222222222202',
  },
  cashSessions: {
    palmierClosedYesterday: '77776200-1111-4777-8777-111111111101',
    palmierOpenToday: '77776200-1111-4777-8777-111111111102',
    escaleOpenToday: '88886200-2222-4888-8888-222222222201',
  },
  staffShifts: {
    palmierKarimMorning: '77776300-1111-4777-8777-111111111101',
    palmierNadiaEvening: '77776300-1111-4777-8777-111111111102',
    escaleMoussaService: '88886300-2222-4888-8888-222222222201',
  },
  loyaltyAccounts: {
    palmierClaireVip: '77776400-1111-4777-8777-111111111101',
    palmierKoffiRegular: '77776400-1111-4777-8777-111111111102',
    escaleAwaSilver: '88886400-2222-4888-8888-222222222201',
  },
  subscriptions: {
    palmier: '77776500-1111-4777-8777-111111111101',
    escale: '88886500-2222-4888-8888-222222222201',
  },
  apiKeys: {
    palmierDemoPublic: '77776600-1111-4777-8777-111111111101',
  },
} as const;

export const SEED_DEMO_PUBLIC_API_KEY = 'qa_live_palmier_demo_public_key_2026';

export async function runSeed(): Promise<void> {
  const { db } = getAdminDb();
  const demoPasswordHash = await hashPassword(
    process.env.SEED_DEMO_PASSWORD ?? 'QuantisDemo2026!'
  );

  await db.transaction(async (tx) => {
    await tx
      .insert(establishments)
      .values([
        {
          id: SEED_IDS.establishments.palmier,
          slug: 'hotel-le-palmier-dor',
          name: "Hôtel Le Palmier d'Or",
          type: 'hotel_restaurant',
          plan: 'premium_3d',
          status: 'active',
          description:
            'Hôtel 5 étoiles en bord de lagune avec atrium panoramique, suites présidentielles et table gastronomique.',
          city: 'Abidjan',
          country: 'CI',
          address: 'Boulevard Lagunaire, Cocody',
          phone: '+225 27 22 00 11 22',
          email: 'contact@palmierdor.example',
          brandingJson: {
            primaryColor: '#14181F',
            accentColor: '#B88A44',
            tagline: "L'hospitalité lagunaire en immersion totale",
          },
          defaultLocale: 'fr',
        },
        {
          id: SEED_IDS.establishments.escale,
          slug: 'restaurant-lescale-lagune',
          name: "Restaurant L'Escale Lagune",
          type: 'restaurant',
          plan: 'pro',
          status: 'active',
          description:
            'Cuisine côtière contemporaine, bar lounge et terrasse vue mer.',
          city: 'Dakar',
          country: 'SN',
          address: 'Corniche Ouest, Almadies',
          phone: '+221 33 820 44 55',
          email: 'bonjour@escalelagune.example',
          brandingJson: {
            primaryColor: '#1D2B2A',
            accentColor: '#C97B4B',
            tagline: 'Saveurs marines et panoramas au coucher du soleil',
          },
          defaultLocale: 'fr',
        },
      ])
      .onConflictDoNothing();

    // Comptes de démonstration avec empreinte Argon2id réelle
    await tx
      .insert(users)
      .values([
        {
          id: SEED_IDS.users.palmierOwner,
          email: 'aminata.kone@palmierdor.example',
          phone: '+225 07 00 11 22 33',
          fullName: 'Aminata Koné',
          passwordHash: demoPasswordHash,
          isPlatformAdmin: false,
        },
        {
          id: SEED_IDS.users.palmierManager,
          email: 'karim.diallo@palmierdor.example',
          phone: '+225 07 00 44 55 66',
          fullName: 'Karim Diallo',
          passwordHash: demoPasswordHash,
          isPlatformAdmin: false,
        },
        {
          id: SEED_IDS.users.palmierStaff,
          email: 'nadia.bamba@palmierdor.example',
          phone: '+225 05 00 77 88 99',
          fullName: 'Nadia Bamba',
          passwordHash: demoPasswordHash,
          isPlatformAdmin: false,
        },
        {
          id: SEED_IDS.users.escaleOwner,
          email: 'moussa.ndiaye@escalelagune.example',
          phone: '+221 77 500 12 34',
          fullName: 'Moussa Ndiaye',
          passwordHash: demoPasswordHash,
          isPlatformAdmin: false,
        },
        {
          id: SEED_IDS.users.clientDemo,
          email: 'claire.client@quantis-demo.example',
          phone: '+225 01 02 03 04 05',
          fullName: 'Claire Touré',
          passwordHash: demoPasswordHash,
          isPlatformAdmin: false,
        },
      ])
      .onConflictDoUpdate({
        target: users.id,
        set: { passwordHash: demoPasswordHash },
        setWhere: eq(users.passwordHash, '!demo-auth-pending-step-2'),
      });

    await tx
      .insert(establishmentMembers)
      .values([
        {
          establishmentId: SEED_IDS.establishments.palmier,
          userId: SEED_IDS.users.palmierOwner,
          role: 'owner',
          isActive: true,
        },
        {
          establishmentId: SEED_IDS.establishments.palmier,
          userId: SEED_IDS.users.palmierManager,
          role: 'manager',
          isActive: true,
          invitedByUserId: SEED_IDS.users.palmierOwner,
        },
        {
          establishmentId: SEED_IDS.establishments.palmier,
          userId: SEED_IDS.users.palmierStaff,
          role: 'staff',
          isActive: true,
          invitedByUserId: SEED_IDS.users.palmierManager,
        },
        {
          establishmentId: SEED_IDS.establishments.palmier,
          userId: SEED_IDS.users.clientDemo,
          role: 'client',
          isActive: true,
        },
        {
          establishmentId: SEED_IDS.establishments.escale,
          userId: SEED_IDS.users.escaleOwner,
          role: 'owner',
          isActive: true,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(tours)
      .values([
        {
          id: SEED_IDS.tours.palmierPublished,
          establishmentId: SEED_IDS.establishments.palmier,
          slug: 'atrium-et-suites',
          title: 'Grand Atrium & Suites Lagunaire',
          description:
            "Découvrez le hall d'accueil monumental et la suite présidentielle avant de réserver.",
          level: 'panorama_360',
          isPublished: true,
          publishedAt: new Date('2026-11-10T10:00:00Z'),
          qrCodeSlug: 'palmier-atrium',
          initialSceneId: SEED_IDS.scenes.palmierLobby,
        },
        {
          id: SEED_IDS.tours.palmierDraft,
          establishmentId: SEED_IDS.establishments.palmier,
          slug: 'spa-piscine-brouillon',
          title: 'Espace Spa & Piscine (Brouillon)',
          description: 'Visite en préparation — non visible publiquement.',
          level: 'panorama_360',
          isPublished: false,
          qrCodeSlug: 'palmier-spa-draft',
          initialSceneId: SEED_IDS.scenes.palmierPoolDraft,
        },
        {
          id: SEED_IDS.tours.escalePublished,
          establishmentId: SEED_IDS.establishments.escale,
          slug: 'salle-et-terrasse',
          title: 'Bar Lounge & Salle Gastronomique',
          description:
            'Explorez la salle et choisissez votre ambiance avant votre venue.',
          level: 'panorama_360',
          isPublished: true,
          publishedAt: new Date('2026-11-12T15:30:00Z'),
          qrCodeSlug: 'escale-lagune',
          initialSceneId: SEED_IDS.scenes.escaleLounge,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(scenes)
      .values([
        {
          id: SEED_IDS.scenes.palmierLobby,
          establishmentId: SEED_IDS.establishments.palmier,
          tourId: SEED_IDS.tours.palmierPublished,
          title: "Grand Atrium d'Accueil",
          roomCategory: 'lobby',
          sortOrder: 1,
          initialYaw: 0.15,
          initialPitch: 0,
          initialFov: 75,
          fallbackImageKey: 'palmier/lobby/fallback.webp',
          thumbnailKey: 'palmier/lobby/thumb.webp',
          previewImageKey: 'palmier/lobby/preview-2k.webp',
          fullImageKey: 'palmier/lobby/full-8k.webp',
          widthPx: 8192,
          heightPx: 4096,
          fileSizeBytes: 2_850_000,
          processingStatus: 'ready',
        },
        {
          id: SEED_IDS.scenes.palmierSuite,
          establishmentId: SEED_IDS.establishments.palmier,
          tourId: SEED_IDS.tours.palmierPublished,
          title: 'Suite Présidentielle Lagune',
          roomCategory: 'suite',
          sortOrder: 2,
          initialYaw: -0.4,
          initialPitch: -0.05,
          initialFov: 72,
          fallbackImageKey: 'palmier/suite/fallback.webp',
          thumbnailKey: 'palmier/suite/thumb.webp',
          previewImageKey: 'palmier/suite/preview-2k.webp',
          fullImageKey: 'palmier/suite/full-8k.webp',
          widthPx: 8192,
          heightPx: 4096,
          fileSizeBytes: 2_410_000,
          processingStatus: 'ready',
        },
        {
          id: SEED_IDS.scenes.palmierPoolDraft,
          establishmentId: SEED_IDS.establishments.palmier,
          tourId: SEED_IDS.tours.palmierDraft,
          title: 'Terrasse Piscine Panoramique',
          roomCategory: 'pool',
          sortOrder: 1,
          initialYaw: 0,
          initialPitch: 0,
          initialFov: 80,
          processingStatus: 'pending',
        },
        {
          id: SEED_IDS.scenes.escaleLounge,
          establishmentId: SEED_IDS.establishments.escale,
          tourId: SEED_IDS.tours.escalePublished,
          title: 'Entrée & Bar Lounge',
          roomCategory: 'bar',
          sortOrder: 1,
          initialYaw: 0.2,
          initialPitch: 0,
          initialFov: 75,
          fallbackImageKey: 'escale/lounge/fallback.webp',
          thumbnailKey: 'escale/lounge/thumb.webp',
          previewImageKey: 'escale/lounge/preview-2k.webp',
          fullImageKey: 'escale/lounge/full-6k.webp',
          widthPx: 6144,
          heightPx: 3072,
          fileSizeBytes: 1_920_000,
          processingStatus: 'ready',
        },
        {
          id: SEED_IDS.scenes.escaleDining,
          establishmentId: SEED_IDS.establishments.escale,
          tourId: SEED_IDS.tours.escalePublished,
          title: 'Salle Gastronomique',
          roomCategory: 'dining_room',
          sortOrder: 2,
          initialYaw: 1.1,
          initialPitch: -0.08,
          initialFov: 70,
          fallbackImageKey: 'escale/dining/fallback.webp',
          thumbnailKey: 'escale/dining/thumb.webp',
          previewImageKey: 'escale/dining/preview-2k.webp',
          fullImageKey: 'escale/dining/full-6k.webp',
          widthPx: 6144,
          heightPx: 3072,
          fileSizeBytes: 2_050_000,
          processingStatus: 'ready',
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(hotspots)
      .values([
        {
          id: SEED_IDS.hotspots.palmierLobbyToSuite,
          establishmentId: SEED_IDS.establishments.palmier,
          sceneId: SEED_IDS.scenes.palmierLobby,
          targetSceneId: SEED_IDS.scenes.palmierSuite,
          kind: 'navigation',
          label: 'Accéder à la Suite Présidentielle',
          description: 'Ascenseur privé vers le dernier étage',
          yaw: 0.78,
          pitch: -0.05,
          sortOrder: 1,
        },
        {
          id: SEED_IDS.hotspots.palmierSuiteToLobby,
          establishmentId: SEED_IDS.establishments.palmier,
          sceneId: SEED_IDS.scenes.palmierSuite,
          targetSceneId: SEED_IDS.scenes.palmierLobby,
          kind: 'navigation',
          label: "Retour au Grand Atrium d'Accueil",
          yaw: -2.4,
          pitch: -0.1,
          sortOrder: 1,
        },
        {
          id: SEED_IDS.hotspots.palmierLobbyInfo,
          establishmentId: SEED_IDS.establishments.palmier,
          sceneId: SEED_IDS.scenes.palmierLobby,
          targetSceneId: null,
          kind: 'info',
          label: 'Réception & Conciergerie 24h/24',
          description: 'Check-in express et accueil VIP dès votre arrivée.',
          yaw: -0.65,
          pitch: 0.04,
          sortOrder: 2,
        },
        {
          id: SEED_IDS.hotspots.escaleLoungeToDining,
          establishmentId: SEED_IDS.establishments.escale,
          sceneId: SEED_IDS.scenes.escaleLounge,
          targetSceneId: SEED_IDS.scenes.escaleDining,
          kind: 'navigation',
          label: 'Entrer dans la Salle Gastronomique',
          yaw: 0.42,
          pitch: -0.04,
          sortOrder: 1,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(captureRequests)
      .values([
        {
          id: SEED_IDS.captureRequests.villaHorizon,
          establishmentId: null,
          requesterUserId: null,
          establishmentName: 'Villa Horizon Assinie',
          establishmentType: 'hotel_restaurant',
          city: 'Assinie',
          address: 'KM 12, Bord de lagune',
          contactName: 'Sébastien Kouadio',
          contactPhone: '+225 07 88 99 00 11',
          contactEmail: 'direction@villahorizon.example',
          estimatedRoomsCount: 18,
          preferredDate: '2026-11-25',
          notes: 'Forfait capture souhaité pour le lobby, 4 bungalows et le restaurant.',
          status: 'scheduled',
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(auditLogs)
      .values([
        {
          id: SEED_IDS.auditLogs.palmierInit,
          establishmentId: SEED_IDS.establishments.palmier,
          actorUserId: SEED_IDS.users.palmierOwner,
          action: 'tour.published',
          targetType: 'tour',
          targetId: SEED_IDS.tours.palmierPublished,
          metadataJson: { slug: 'atrium-et-suites' },
        },
      ])
      .onConflictDoNothing();

    // Données de démonstration Phase 2 : Menus & Ressources réservables
    await tx
      .insert(menuCategories)
      .values([
        {
          id: SEED_IDS.menuCategories.palmierDishes,
          establishmentId: SEED_IDS.establishments.palmier,
          name: 'Spécialités du Chef',
          description: 'Cuisine gastronomique ivoirienne et grillades au feu de bois.',
          sortOrder: 1,
          isActive: true,
        },
        {
          id: SEED_IDS.menuCategories.palmierDrinks,
          establishmentId: SEED_IDS.establishments.palmier,
          name: 'Boissons & Cocktails',
          description: 'Jus frais pressés et créations maison.',
          sortOrder: 2,
          isActive: true,
        },
        {
          id: SEED_IDS.menuCategories.escaleStarters,
          establishmentId: SEED_IDS.establishments.escale,
          name: 'Entrées Marines',
          description: 'Produits frais de la pêche du jour.',
          sortOrder: 1,
          isActive: true,
        },
        {
          id: SEED_IDS.menuCategories.escaleMains,
          establishmentId: SEED_IDS.establishments.escale,
          name: 'Plats Signatures',
          description: 'Recettes côtières revisitées.',
          sortOrder: 2,
          isActive: true,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(menuItems)
      .values([
        {
          id: SEED_IDS.menuItems.palmierGarbaRoyal,
          establishmentId: SEED_IDS.establishments.palmier,
          categoryId: SEED_IDS.menuCategories.palmierDishes,
          name: 'Pavé de Thon Grillé & Attiéké Royal',
          description: 'Thon rouge saisi minute, attiéké fin, sauce tomate épicée et légumes croquants.',
          priceMinor: 9500,
          currency: 'XOF',
          prepTimeMinutes: 20,
          isAvailable: true,
          isFeatured: true,
          sortOrder: 1,
        },
        {
          id: SEED_IDS.menuItems.palmierPouletBraise,
          establishmentId: SEED_IDS.establishments.palmier,
          categoryId: SEED_IDS.menuCategories.palmierDishes,
          name: 'Poulet Braisé aux Épices Douces',
          description: 'Demi-poulet fermier mariné 24h, alloco doré et sauce verte.',
          priceMinor: 7500,
          currency: 'XOF',
          prepTimeMinutes: 25,
          isAvailable: true,
          isFeatured: false,
          sortOrder: 2,
        },
        {
          id: SEED_IDS.menuItems.palmierBissapFrais,
          establishmentId: SEED_IDS.establishments.palmier,
          categoryId: SEED_IDS.menuCategories.palmierDrinks,
          name: 'Infusion Bissap Menthe & Gingembre',
          description: 'Fleurs d’hibiscus infusées à froid, menthe fraîche.',
          priceMinor: 2500,
          currency: 'XOF',
          prepTimeMinutes: 5,
          isAvailable: true,
          isFeatured: false,
          sortOrder: 1,
        },
        {
          id: SEED_IDS.menuItems.escaleCevicheDorade,
          establishmentId: SEED_IDS.establishments.escale,
          categoryId: SEED_IDS.menuCategories.escaleStarters,
          name: 'Ceviche de Dorade Citron Vert',
          description: 'Dorade fraîche marinée, mangue verte et coriandre.',
          priceMinor: 6500,
          currency: 'XOF',
          prepTimeMinutes: 12,
          isAvailable: true,
          isFeatured: false,
          sortOrder: 1,
        },
        {
          id: SEED_IDS.menuItems.escaleThieboudienne,
          establishmentId: SEED_IDS.establishments.escale,
          categoryId: SEED_IDS.menuCategories.escaleMains,
          name: 'Thiéboudienne du Chef',
          description: 'Mérou frais, riz parfumé, légumes fondants et tamarin.',
          priceMinor: 11000,
          currency: 'XOF',
          prepTimeMinutes: 25,
          isAvailable: true,
          isFeatured: true,
          sortOrder: 1,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(bookableResources)
      .values([
        {
          id: SEED_IDS.resources.palmierSuitePres,
          establishmentId: SEED_IDS.establishments.palmier,
          kind: 'suite',
          code: 'SUITE-01',
          name: 'Suite Présidentielle Lagune',
          capacity: 2,
          basePriceMinor: 145000,
          currency: 'XOF',
          sceneId: SEED_IDS.scenes.palmierSuite,
          isActive: true,
        },
        {
          id: SEED_IDS.resources.palmierTableLagune,
          establishmentId: SEED_IDS.establishments.palmier,
          kind: 'table',
          code: 'T-LAG-04',
          name: 'Table Terrasse Lagune 04',
          capacity: 4,
          basePriceMinor: 0,
          currency: 'XOF',
          sceneId: SEED_IDS.scenes.palmierLobby,
          isActive: true,
        },
        {
          id: SEED_IDS.resources.palmierRoomDeluxe,
          establishmentId: SEED_IDS.establishments.palmier,
          kind: 'room',
          code: 'CH-102',
          name: 'Chambre Deluxe Vue Lagune',
          capacity: 2,
          basePriceMinor: 75000,
          currency: 'XOF',
          sceneId: SEED_IDS.scenes.palmierSuite,
          isActive: true,
        },
        {
          id: SEED_IDS.resources.escaleTableMer,
          establishmentId: SEED_IDS.establishments.escale,
          kind: 'table',
          code: 'T-MER-01',
          name: 'Table Vue Mer 01',
          capacity: 4,
          basePriceMinor: 0,
          currency: 'XOF',
          sceneId: SEED_IDS.scenes.escaleDining,
          isActive: true,
        },
      ])
      .onConflictDoNothing();

    const now = new Date();
    const tenMinAgo = new Date(now.getTime() - 10 * 60_000);
    const twentyMinAgo = new Date(now.getTime() - 20 * 60_000);

    await tx
      .insert(orders)
      .values([
        {
          id: SEED_IDS.orders.palmierDineInConfirmed,
          establishmentId: SEED_IDS.establishments.palmier,
          customerUserId: SEED_IDS.users.clientDemo,
          orderNumber: 'CMD-DEMO-101',
          serviceMode: 'dine_in',
          tableLabel: 'Table Terrasse 04',
          customerName: 'Claire Kouassi',
          customerPhone: '+225 07 08 09 10 11',
          notes: 'Sauce pimentée servie à part',
          status: 'confirmed',
          totalMinor: 21500,
          currency: 'XOF',
          confirmedAt: tenMinAgo,
        },
        {
          id: SEED_IDS.orders.palmierTakeawayPreparing,
          establishmentId: SEED_IDS.establishments.palmier,
          customerUserId: null,
          orderNumber: 'CMD-DEMO-102',
          serviceMode: 'takeaway',
          tableLabel: null,
          customerName: 'Seydou Traoré',
          customerPhone: '+225 05 44 33 22 11',
          notes: 'Passage dans 20 min',
          status: 'preparing',
          totalMinor: 7500,
          currency: 'XOF',
          confirmedAt: twentyMinAgo,
        },
        {
          id: SEED_IDS.orders.escaleDineInConfirmed,
          establishmentId: SEED_IDS.establishments.escale,
          customerUserId: null,
          orderNumber: 'CMD-DEMO-201',
          serviceMode: 'dine_in',
          tableLabel: 'Table Mer 01',
          customerName: 'Fatou Diop',
          customerPhone: '+221 77 123 45 67',
          notes: null,
          status: 'confirmed',
          totalMinor: 11000,
          currency: 'XOF',
          confirmedAt: tenMinAgo,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(orderItems)
      .values([
        {
          id: SEED_IDS.orderItems.palmierOrder1Line1,
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: SEED_IDS.orders.palmierDineInConfirmed,
          menuItemId: SEED_IDS.menuItems.palmierGarbaRoyal,
          itemName: 'Pavé de Thon Grillé & Attiéké Royal',
          unitPriceMinor: 9500,
          quantity: 2,
          lineTotalMinor: 19000,
          notes: 'Cuisson à point',
        },
        {
          id: SEED_IDS.orderItems.palmierOrder1Line2,
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: SEED_IDS.orders.palmierDineInConfirmed,
          menuItemId: SEED_IDS.menuItems.palmierBissapFrais,
          itemName: 'Infusion Bissap Menthe & Gingembre',
          unitPriceMinor: 2500,
          quantity: 1,
          lineTotalMinor: 2500,
          notes: null,
        },
        {
          id: SEED_IDS.orderItems.palmierOrder2Line1,
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: SEED_IDS.orders.palmierTakeawayPreparing,
          menuItemId: SEED_IDS.menuItems.palmierPouletBraise,
          itemName: 'Poulet Braisé aux Épices Douces',
          unitPriceMinor: 7500,
          quantity: 1,
          lineTotalMinor: 7500,
          notes: null,
        },
        {
          id: SEED_IDS.orderItems.escaleOrder1Line1,
          establishmentId: SEED_IDS.establishments.escale,
          orderId: SEED_IDS.orders.escaleDineInConfirmed,
          menuItemId: SEED_IDS.menuItems.escaleThieboudienne,
          itemName: 'Thiéboudienne du Chef',
          unitPriceMinor: 11000,
          quantity: 1,
          lineTotalMinor: 11000,
          notes: null,
        },
      ])
      .onConflictDoNothing();

    const tomorrowStart = new Date(now);
    tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);
    tomorrowStart.setUTCHours(19, 30, 0, 0);
    const tomorrowEnd = new Date(tomorrowStart.getTime() + 2 * 3600_000);

    const nextWeekCheckIn = new Date(now);
    nextWeekCheckIn.setUTCDate(nextWeekCheckIn.getUTCDate() + 5);
    nextWeekCheckIn.setUTCHours(14, 0, 0, 0);
    const nextWeekCheckOut = new Date(nextWeekCheckIn);
    nextWeekCheckOut.setUTCDate(nextWeekCheckOut.getUTCDate() + 2);
    nextWeekCheckOut.setUTCHours(11, 0, 0, 0);

    await tx
      .insert(reservations)
      .values([
        {
          id: SEED_IDS.reservations.palmierTableConfirmed,
          establishmentId: SEED_IDS.establishments.palmier,
          resourceId: SEED_IDS.resources.palmierTableLagune,
          customerUserId: SEED_IDS.users.clientDemo,
          reservationCode: 'RSV-DEMO-101',
          kind: 'table',
          guestName: 'Claire Kouassi',
          guestPhone: '+225 07 08 09 10 11',
          guestEmail: 'claire.client@quantis-demo.example',
          partySize: 4,
          startsAt: tomorrowStart,
          endsAt: tomorrowEnd,
          status: 'confirmed',
          depositMinor: 0,
          currency: 'XOF',
          notes: 'Dîner d’anniversaire en terrasse',
        },
        {
          id: SEED_IDS.reservations.palmierSuitePending,
          establishmentId: SEED_IDS.establishments.palmier,
          resourceId: SEED_IDS.resources.palmierSuitePres,
          customerUserId: null,
          reservationCode: 'RSV-DEMO-102',
          kind: 'suite',
          guestName: 'Mariam Ouattara',
          guestPhone: '+225 05 11 22 33 44',
          guestEmail: null,
          partySize: 2,
          startsAt: nextWeekCheckIn,
          endsAt: nextWeekCheckOut,
          status: 'pending',
          depositMinor: 0,
          currency: 'XOF',
          notes: 'Arrivée tardive prévue à 21h',
        },
        {
          id: SEED_IDS.reservations.escaleTableConfirmed,
          establishmentId: SEED_IDS.establishments.escale,
          resourceId: SEED_IDS.resources.escaleTableMer,
          customerUserId: null,
          reservationCode: 'RSV-DEMO-201',
          kind: 'table',
          guestName: 'Ibrahima Sarr',
          guestPhone: '+221 77 555 44 33',
          guestEmail: null,
          partySize: 3,
          startsAt: tomorrowStart,
          endsAt: tomorrowEnd,
          status: 'confirmed',
          depositMinor: 0,
          currency: 'XOF',
          notes: null,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(paymentTransactions)
      .values([
        {
          id: SEED_IDS.payments.palmierOrder1Wave,
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: SEED_IDS.orders.palmierDineInConfirmed,
          reservationId: null,
          provider: 'wave',
          status: 'succeeded',
          amountMinor: 21500,
          currency: 'XOF',
          platformFeeMinor: 430,
          providerReference: 'QA-WAVE-DEMO-101',
          checkoutUrl: `/paiement/${SEED_IDS.payments.palmierOrder1Wave}`,
          webhookEventId: 'wh_demo_wave_101',
          paidAt: tenMinAgo,
        },
        {
          id: SEED_IDS.payments.escaleOrder1Orange,
          establishmentId: SEED_IDS.establishments.escale,
          orderId: SEED_IDS.orders.escaleDineInConfirmed,
          reservationId: null,
          provider: 'orange_money',
          status: 'succeeded',
          amountMinor: 11000,
          currency: 'XOF',
          platformFeeMinor: 220,
          providerReference: 'QA-OM-DEMO-201',
          checkoutUrl: `/paiement/${SEED_IDS.payments.escaleOrder1Orange}`,
          webhookEventId: 'wh_demo_om_201',
          paidAt: tenMinAgo,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(notificationLogs)
      .values([
        {
          id: SEED_IDS.notifications.palmierOrder1Whatsapp,
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: SEED_IDS.orders.palmierDineInConfirmed,
          reservationId: null,
          channel: 'whatsapp',
          recipientMasked: '+225 •• •• •• 10 11',
          templateKey: 'order_confirmed_fr',
          messagePreview:
            "Quantis Atrium · Hôtel Le Palmier d'Or : Votre commande CMD-DEMO-101 (21 500 FCFA) est confirmée et transmise en cuisine.",
          status: 'sent',
          providerMessageId: 'wa_demo_101',
          sentAt: tenMinAgo,
        },
        {
          id: SEED_IDS.notifications.palmierRsv1Sms,
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: null,
          reservationId: SEED_IDS.reservations.palmierTableConfirmed,
          channel: 'sms',
          recipientMasked: '+225 •• •• •• 10 11',
          templateKey: 'reservation_confirmed_fr',
          messagePreview:
            "Quantis Atrium · Hôtel Le Palmier d'Or : Votre réservation RSV-DEMO-101 pour 4 pers. est confirmée.",
          status: 'sent',
          providerMessageId: 'sms_demo_101',
          sentAt: tenMinAgo,
        },
        {
          id: SEED_IDS.notifications.escaleOrder1Sms,
          establishmentId: SEED_IDS.establishments.escale,
          orderId: SEED_IDS.orders.escaleDineInConfirmed,
          reservationId: null,
          channel: 'sms',
          recipientMasked: '+221 •• ••• 44 33',
          templateKey: 'order_confirmed_fr',
          messagePreview:
            "Quantis Atrium · L'Escale Lagune : Votre commande CMD-DEMO-201 (11 000 FCFA) est confirmée.",
          status: 'sent',
          providerMessageId: 'sms_demo_201',
          sentAt: tenMinAgo,
        },
      ])
      .onConflictDoNothing();

    // Avis clients de démonstration (Phase 3)
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
    const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);

    await tx
      .insert(reviews)
      .values([
        {
          id: SEED_IDS.reviews.palmierStay5Star,
          establishmentId: SEED_IDS.establishments.palmier,
          authorUserId: null,
          authorName: 'Aïcha Ouattara',
          rating: 5,
          comment:
            "La visite 360° m'a permis de choisir exactement la suite avec vue sur la lagune avant même d'arriver à Abidjan. Accueil impeccable et carte gastronomique au niveau.",
          visitContext: 'stay',
          isPublished: true,
          ownerReply:
            'Merci beaucoup Aïcha ! Toute l’équipe du Palmier d’Or sera ravie de vous accueillir à nouveau très bientôt.',
          ownerRepliedAt: twoDaysAgo,
          createdAt: fiveDaysAgo,
          updatedAt: twoDaysAgo,
        },
        {
          id: SEED_IDS.reviews.palmierDining4Star,
          establishmentId: SEED_IDS.establishments.palmier,
          authorUserId: null,
          authorName: 'Jean-Baptiste Kouassi',
          rating: 4,
          comment:
            'Très belle terrasse et commande QR code rapide pour le dîner. Mention spéciale au poisson braisé et au service attentionné.',
          visitContext: 'dining',
          isPublished: true,
          ownerReply: null,
          ownerRepliedAt: null,
          createdAt: twoDaysAgo,
          updatedAt: twoDaysAgo,
        },
        {
          id: SEED_IDS.reviews.escaleDining5Star,
          establishmentId: SEED_IDS.establishments.escale,
          authorUserId: null,
          authorName: 'Fatou Sarr',
          rating: 5,
          comment:
            'Cadre magnifique face à l’océan aux Almadies. Nous avons visité le patio en 360° puis réservé notre table en ligne en deux clics sans appeler.',
          visitContext: 'tour',
          isPublished: true,
          ownerReply: null,
          ownerRepliedAt: null,
          createdAt: twoDaysAgo,
          updatedAt: twoDaysAgo,
        },
      ])
      .onConflictDoNothing();

    // Zones de livraison et livreurs de démonstration (Phase 4)
    await tx
      .insert(deliveryZones)
      .values([
        {
          id: SEED_IDS.deliveryZones.palmierCocody,
          establishmentId: SEED_IDS.establishments.palmier,
          name: 'Cocody · Riviera & Deux Plateaux',
          description: 'Livraison express autour de la lagune et Cocody Centre.',
          feeMinor: 1500,
          minOrderMinor: 5000,
          currency: 'XOF',
          estimatedMinutes: 30,
          centerLat: 5.36,
          centerLng: -3.9962,
          radiusKm: 6,
          isActive: true,
          sortOrder: 1,
        },
        {
          id: SEED_IDS.deliveryZones.palmierPlateau,
          establishmentId: SEED_IDS.establishments.palmier,
          name: 'Plateau & Marcory',
          description: 'Quartier des affaires et Zone 4.',
          feeMinor: 2500,
          minOrderMinor: 8000,
          currency: 'XOF',
          estimatedMinutes: 40,
          centerLat: 5.3204,
          centerLng: -4.0161,
          radiusKm: 8,
          isActive: true,
          sortOrder: 2,
        },
        {
          id: SEED_IDS.deliveryZones.escaleAlmadies,
          establishmentId: SEED_IDS.establishments.escale,
          name: 'Almadies & Ngor',
          description: 'Corniche Ouest, Virage et Ngor.',
          feeMinor: 1500,
          minOrderMinor: 5000,
          currency: 'XOF',
          estimatedMinutes: 25,
          centerLat: 14.7453,
          centerLng: -17.5142,
          radiusKm: 5,
          isActive: true,
          sortOrder: 1,
        },
        {
          id: SEED_IDS.deliveryZones.escalePlateau,
          establishmentId: SEED_IDS.establishments.escale,
          name: 'Plateau · Mermoz & Point E',
          description: 'Livraison chaude en sac isotherme vers le centre.',
          feeMinor: 2500,
          minOrderMinor: 8000,
          currency: 'XOF',
          estimatedMinutes: 40,
          centerLat: 14.6937,
          centerLng: -17.4441,
          radiusKm: 7,
          isActive: true,
          sortOrder: 2,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(deliveryDrivers)
      .values([
        {
          id: SEED_IDS.deliveryDrivers.palmierCourierStaff,
          establishmentId: SEED_IDS.establishments.palmier,
          userId: SEED_IDS.users.palmierStaff,
          fullName: 'Nadia Bamba (Coursier)',
          phone: '+225 05 00 77 88 99',
          vehicleType: 'moto',
          vehiclePlate: 'AB-4920-CI',
          isActive: true,
          isAvailable: true,
        },
        {
          id: SEED_IDS.deliveryDrivers.palmierCourierSekou,
          establishmentId: SEED_IDS.establishments.palmier,
          userId: null,
          fullName: 'Sékou Coulibaly',
          phone: '+225 07 11 22 33 44',
          vehicleType: 'moto',
          vehiclePlate: 'AB-8812-CI',
          isActive: true,
          isAvailable: true,
        },
        {
          id: SEED_IDS.deliveryDrivers.escaleCourierCheikh,
          establishmentId: SEED_IDS.establishments.escale,
          userId: null,
          fullName: 'Cheikh Diop',
          phone: '+221 77 333 44 55',
          vehicleType: 'moto',
          vehiclePlate: 'DK-3109-SN',
          isActive: true,
          isAvailable: true,
        },
      ])
      .onConflictDoNothing();

    const demoGlbBytes = generateDemoBinaryGlbBuffer().length;
    const demoPlyFullBytes = generateDemoBinaryPlyScanBuffer(900).length;
    const demoPlyMobileBytes = generateDemoBinaryPlyScanBuffer(260).length;

    await tx
      .insert(immersiveSpaces)
      .values([
        {
          id: SEED_IDS.immersiveSpaces.palmierFloorplan3d,
          establishmentId: SEED_IDS.establishments.palmier,
          tourId: SEED_IDS.tours.palmierPublished,
          slug: 'plan-3d-atrium-suites',
          title: 'Plan 3D Atrium & Suites',
          description:
            'Maquette 3D interactive du pavillon lagunaire : restaurant, salon bar, chambres Deluxe et Suite Présidentielle.',
          level: 'model_3d',
          fileFormat: 'procedural_plan',
          modelAssetKey: null,
          mobileAssetKey: 'palmier/3d/pavilion-mobile.glb',
          fileSizeBytes: 0,
          mobileFileSizeBytes: demoGlbBytes,
          defaultCameraJson: {
            position: [11, 8.5, 13],
            target: [0, 0.8, 0],
            dollhousePosition: [0, 18, 12],
            dollhouseTarget: [0, 0, 0],
            fov: 46,
          },
          floorplanConfigJson: {
            widthMeters: 18,
            depthMeters: 14,
            wallHeightMeters: 3.1,
            floorColor: '#1f2824',
            wallColor: '#e8e0d2',
            zones: [
              {
                id: 'zone-salle',
                label: 'Salle Lagunaire',
                x: -4,
                z: 2.5,
                width: 8,
                depth: 6.5,
                height: 0.14,
                color: '#176b54',
              },
              {
                id: 'zone-bar',
                label: 'Lounge & Bar',
                x: 4.5,
                z: 2.5,
                width: 6.5,
                depth: 6.5,
                height: 0.14,
                color: '#b88a44',
              },
              {
                id: 'zone-suites',
                label: 'Aile Suites & Chambres',
                x: 0,
                z: -3.5,
                width: 15,
                depth: 5.5,
                height: 0.18,
                color: '#2c4c42',
              },
            ],
          },
          isPublished: true,
          publishedAt: now,
          sortOrder: 0,
        },
        {
          id: SEED_IDS.immersiveSpaces.escaleTerraceScan,
          establishmentId: SEED_IDS.establishments.escale,
          tourId: SEED_IDS.tours.escalePublished,
          slug: 'scan-3d-terrasse-ocean',
          title: 'Scan 3D Terrasse Océan',
          description:
            'Relevé 3D nuage de points de la pergola et des tables face aux Almadies, avec variante allégée mobile.',
          level: 'scan_3d',
          fileFormat: 'ply',
          modelAssetKey: 'escale/3d/terrace-scan.ply',
          mobileAssetKey: 'escale/3d/terrace-scan-mobile.ply',
          fileSizeBytes: demoPlyFullBytes,
          mobileFileSizeBytes: demoPlyMobileBytes,
          defaultCameraJson: {
            position: [8, 5.2, 9.5],
            target: [0, 0.9, 0],
            dollhousePosition: [0, 14, 9],
            dollhouseTarget: [0, 0, 0],
            fov: 48,
          },
          floorplanConfigJson: null,
          isPublished: true,
          publishedAt: now,
          sortOrder: 0,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(spatialPins)
      .values([
        {
          id: SEED_IDS.spatialPins.palmierTableLagune,
          establishmentId: SEED_IDS.establishments.palmier,
          spaceId: SEED_IDS.immersiveSpaces.palmierFloorplan3d,
          resourceId: SEED_IDS.resources.palmierTableLagune,
          menuItemId: null,
          kind: 'resource',
          label: 'Table Vue Lagune T-04',
          description: 'Table 4 couverts au bord de la baie vitrée.',
          posX: -4.2,
          posY: 0.85,
          posZ: 2.6,
          color: '#d9b26f',
          metadataJson: {
            shape: 'table_rect',
            widthMeters: 1.5,
            depthMeters: 1.0,
          },
          sortOrder: 0,
        },
        {
          id: SEED_IDS.spatialPins.palmierRoomDeluxe,
          establishmentId: SEED_IDS.establishments.palmier,
          spaceId: SEED_IDS.immersiveSpaces.palmierFloorplan3d,
          resourceId: SEED_IDS.resources.palmierRoomDeluxe,
          menuItemId: null,
          kind: 'resource',
          label: 'Chambre Deluxe Jardin 104',
          description: 'Chambre double calme côté jardin tropical.',
          posX: -4.5,
          posY: 1.0,
          posZ: -3.6,
          color: '#34d399',
          metadataJson: {
            shape: 'bed',
            widthMeters: 2.2,
            depthMeters: 2.0,
          },
          sortOrder: 1,
        },
        {
          id: SEED_IDS.spatialPins.palmierSuitePres,
          establishmentId: SEED_IDS.establishments.palmier,
          spaceId: SEED_IDS.immersiveSpaces.palmierFloorplan3d,
          resourceId: SEED_IDS.resources.palmierSuitePres,
          menuItemId: null,
          kind: 'resource',
          label: 'Suite Présidentielle 201',
          description: 'Suite panoramique avec terrasse privée et salon.',
          posX: 4.0,
          posY: 1.15,
          posZ: -3.6,
          color: '#fbbf24',
          metadataJson: {
            shape: 'bed',
            widthMeters: 2.8,
            depthMeters: 2.4,
          },
          sortOrder: 2,
        },
        {
          id: SEED_IDS.spatialPins.palmierLoungeBar,
          establishmentId: SEED_IDS.establishments.palmier,
          spaceId: SEED_IDS.immersiveSpaces.palmierFloorplan3d,
          resourceId: null,
          menuItemId: SEED_IDS.menuItems.palmierBissapFrais,
          kind: 'menu_spot',
          label: 'Bar Signature & Jus Frais',
          description: 'Cocktails maison et jus de bissap pressés minute.',
          posX: 4.6,
          posY: 1.1,
          posZ: 2.4,
          color: '#f472b6',
          metadataJson: { shape: 'beacon' },
          sortOrder: 3,
        },
        {
          id: SEED_IDS.spatialPins.escaleTableMer,
          establishmentId: SEED_IDS.establishments.escale,
          spaceId: SEED_IDS.immersiveSpaces.escaleTerraceScan,
          resourceId: SEED_IDS.resources.escaleTableMer,
          menuItemId: null,
          kind: 'resource',
          label: 'Table Front de Mer M-02',
          description: 'Table face au coucher du soleil sur les Almadies.',
          posX: 0.2,
          posY: 0.9,
          posZ: 2.2,
          color: '#38bdf8',
          metadataJson: {
            shape: 'table_round',
            widthMeters: 1.3,
            depthMeters: 1.3,
          },
          sortOrder: 0,
        },
        {
          id: SEED_IDS.spatialPins.escaleChefPass,
          establishmentId: SEED_IDS.establishments.escale,
          spaceId: SEED_IDS.immersiveSpaces.escaleTerraceScan,
          resourceId: null,
          menuItemId: SEED_IDS.menuItems.escaleThieboudienne,
          kind: 'menu_spot',
          label: 'Spécialité du Chef — Thiéboudienne',
          description: 'Cuisine ouverte et braise face à l’océan.',
          posX: -2.2,
          posY: 1.1,
          posZ: -1.4,
          color: '#fbbf24',
          metadataJson: { shape: 'beacon' },
          sortOrder: 1,
        },
      ])
      .onConflictDoNothing();

    // Phase 6.1 — Stocks initiaux, sessions de caisse & planning équipe
    await tx
      .insert(inventoryItems)
      .values([
        {
          id: SEED_IDS.inventoryItems.palmierAttieke,
          establishmentId: SEED_IDS.establishments.palmier,
          menuItemId: SEED_IDS.menuItems.palmierGarbaRoyal,
          sku: 'PAL-ATT-001',
          name: 'Attiéké frais grand grain',
          category: 'cuisine',
          unit: 'kg',
          currentQty: 28.5,
          reorderThreshold: 10,
          unitCostMinor: 1200,
          currency: 'XOF',
          supplierName: 'Coopérative Dabou',
          isActive: true,
        },
        {
          id: SEED_IDS.inventoryItems.palmierThonFrais,
          establishmentId: SEED_IDS.establishments.palmier,
          menuItemId: SEED_IDS.menuItems.palmierGarbaRoyal,
          sku: 'PAL-THO-002',
          name: 'Thon frais entier (port pêche)',
          category: 'cuisine',
          unit: 'kg',
          currentQty: 14,
          reorderThreshold: 8,
          unitCostMinor: 3500,
          currency: 'XOF',
          supplierName: 'Marée Lagune Abidjan',
          isActive: true,
        },
        {
          id: SEED_IDS.inventoryItems.palmierBissapFleurs,
          establishmentId: SEED_IDS.establishments.palmier,
          menuItemId: SEED_IDS.menuItems.palmierBissapFrais,
          sku: 'PAL-BIS-003',
          name: 'Fleurs d’hibiscus séchées (Bissap)',
          category: 'bar',
          unit: 'kg',
          currentQty: 2.5,
          reorderThreshold: 5,
          unitCostMinor: 2800,
          currency: 'XOF',
          supplierName: 'Verte Savane',
          isActive: true,
        },
        {
          id: SEED_IDS.inventoryItems.palmierLingeSuite,
          establishmentId: SEED_IDS.establishments.palmier,
          menuItemId: null,
          sku: 'PAL-LIN-004',
          name: 'Parures de draps satin coton 5★',
          category: 'hotel',
          unit: 'pack',
          currentQty: 24,
          reorderThreshold: 8,
          unitCostMinor: 18500,
          currency: 'XOF',
          supplierName: 'Atrium Hôtellerie',
          isActive: true,
        },
        {
          id: SEED_IDS.inventoryItems.escaleRizBrise,
          establishmentId: SEED_IDS.establishments.escale,
          menuItemId: SEED_IDS.menuItems.escaleThieboudienne,
          sku: 'ESC-RIZ-001',
          name: 'Riz parfumé brisé sénégalais',
          category: 'cuisine',
          unit: 'kg',
          currentQty: 42,
          reorderThreshold: 15,
          unitCostMinor: 850,
          currency: 'XOF',
          supplierName: 'Comptoir du Fleuve',
          isActive: true,
        },
        {
          id: SEED_IDS.inventoryItems.escaleDorade,
          establishmentId: SEED_IDS.establishments.escale,
          menuItemId: SEED_IDS.menuItems.escaleCevicheDorade,
          sku: 'ESC-DOR-002',
          name: 'Dorade royale fraîche du matin',
          category: 'cuisine',
          unit: 'kg',
          currentQty: 4.5,
          reorderThreshold: 6,
          unitCostMinor: 4200,
          currency: 'XOF',
          supplierName: 'Pêcheurs des Almadies',
          isActive: true,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(inventoryMovements)
      .values([
        {
          id: '77776111-1111-4777-8777-111111111101',
          establishmentId: SEED_IDS.establishments.palmier,
          itemId: SEED_IDS.inventoryItems.palmierAttieke,
          actorUserId: SEED_IDS.users.palmierManager,
          movementType: 'restock',
          deltaQty: 30,
          balanceAfter: 30,
          unitCostMinor: 1200,
          notes: 'Livraison matinale Coopérative Dabou',
        },
        {
          id: '77776111-1111-4777-8777-111111111102',
          establishmentId: SEED_IDS.establishments.palmier,
          itemId: SEED_IDS.inventoryItems.palmierAttieke,
          actorUserId: SEED_IDS.users.palmierManager,
          movementType: 'sale_deduction',
          deltaQty: -1.5,
          balanceAfter: 28.5,
          unitCostMinor: 1200,
          notes: 'Sortie service déjeuner',
        },
        {
          id: '88886111-2222-4888-8888-222222222201',
          establishmentId: SEED_IDS.establishments.escale,
          itemId: SEED_IDS.inventoryItems.escaleRizBrise,
          actorUserId: SEED_IDS.users.escaleOwner,
          movementType: 'restock',
          deltaQty: 42,
          balanceAfter: 42,
          unitCostMinor: 850,
          notes: 'Réception sac 50kg entamé',
        },
      ])
      .onConflictDoNothing();

    const yesterdayOpen = new Date(now.getTime() - 28 * 3600_000);
    const yesterdayClose = new Date(now.getTime() - 16 * 3600_000);
    const todayOpen = new Date(now.getTime() - 4 * 3600_000);

    await tx
      .insert(cashRegisterSessions)
      .values([
        {
          id: SEED_IDS.cashSessions.palmierClosedYesterday,
          establishmentId: SEED_IDS.establishments.palmier,
          openedByUserId: SEED_IDS.users.palmierManager,
          closedByUserId: SEED_IDS.users.palmierOwner,
          registerName: 'Caisse principale Atrium',
          status: 'closed',
          openingFloatMinor: 50000,
          expectedCashMinor: 142500,
          countedCashMinor: 142500,
          varianceMinor: 0,
          mobileAndCardMinor: 215000,
          currency: 'XOF',
          notes: 'Clôture du soir vérifiée sans écart.',
          openedAt: yesterdayOpen,
          closedAt: yesterdayClose,
        },
        {
          id: SEED_IDS.cashSessions.palmierOpenToday,
          establishmentId: SEED_IDS.establishments.palmier,
          openedByUserId: SEED_IDS.users.palmierManager,
          closedByUserId: null,
          registerName: 'Caisse principale Atrium',
          status: 'open',
          openingFloatMinor: 50000,
          expectedCashMinor: 50000,
          countedCashMinor: null,
          varianceMinor: 0,
          mobileAndCardMinor: 0,
          currency: 'XOF',
          notes: 'Fonds de caisse du service en cours.',
          openedAt: todayOpen,
          closedAt: null,
        },
        {
          id: SEED_IDS.cashSessions.escaleOpenToday,
          establishmentId: SEED_IDS.establishments.escale,
          openedByUserId: SEED_IDS.users.escaleOwner,
          closedByUserId: null,
          registerName: 'Caisse Terrasse Almadies',
          status: 'open',
          openingFloatMinor: 35000,
          expectedCashMinor: 35000,
          countedCashMinor: null,
          varianceMinor: 0,
          mobileAndCardMinor: 0,
          currency: 'XOF',
          notes: 'Ouverture service terrasse.',
          openedAt: todayOpen,
          closedAt: null,
        },
      ])
      .onConflictDoNothing();

    const shift1Start = new Date(now.getTime() + 1 * 3600_000);
    const shift1End = new Date(now.getTime() + 9 * 3600_000);
    const shift2Start = new Date(now.getTime() + 10 * 3600_000);
    const shift2End = new Date(now.getTime() + 18 * 3600_000);

    await tx
      .insert(staffShifts)
      .values([
        {
          id: SEED_IDS.staffShifts.palmierKarimMorning,
          establishmentId: SEED_IDS.establishments.palmier,
          staffUserId: SEED_IDS.users.palmierManager,
          station: 'management',
          roleLabel: 'Responsable salle & caisse',
          startsAt: shift1Start,
          endsAt: shift1End,
          status: 'confirmed',
          notes: 'Briefing équipe et suivi caisse.',
        },
        {
          id: SEED_IDS.staffShifts.palmierNadiaEvening,
          establishmentId: SEED_IDS.establishments.palmier,
          staffUserId: SEED_IDS.users.palmierStaff,
          station: 'salle',
          roleLabel: 'Cheffe de rang lagune & livraisons',
          startsAt: shift2Start,
          endsAt: shift2End,
          status: 'scheduled',
          notes: 'Service dîner + suivi remises.',
        },
        {
          id: SEED_IDS.staffShifts.escaleMoussaService,
          establishmentId: SEED_IDS.establishments.escale,
          staffUserId: SEED_IDS.users.escaleOwner,
          station: 'accueil',
          roleLabel: 'Direction & accueil terrasse',
          startsAt: shift1Start,
          endsAt: shift1End,
          status: 'confirmed',
          notes: null,
        },
      ])
      .onConflictDoNothing();

    // Phase 6.2 — Comptes fidélité clients & historique points
    await tx
      .insert(loyaltyAccounts)
      .values([
        {
          id: SEED_IDS.loyaltyAccounts.palmierClaireVip,
          establishmentId: SEED_IDS.establishments.palmier,
          customerUserId: SEED_IDS.users.clientDemo,
          customerPhone: '+225 01 02 03 04 05',
          customerName: 'Claire Touré',
          pointsBalance: 1680,
          lifetimePoints: 2180,
          tier: 'or',
          visitsCount: 7,
          lastActivityAt: now,
        },
        {
          id: SEED_IDS.loyaltyAccounts.palmierKoffiRegular,
          establishmentId: SEED_IDS.establishments.palmier,
          customerUserId: null,
          customerPhone: '+225 07 88 99 00 11',
          customerName: 'Ibrahim Koffi',
          pointsBalance: 640,
          lifetimePoints: 640,
          tier: 'argent',
          visitsCount: 3,
          lastActivityAt: yesterdayClose,
        },
        {
          id: SEED_IDS.loyaltyAccounts.escaleAwaSilver,
          establishmentId: SEED_IDS.establishments.escale,
          customerUserId: null,
          customerPhone: '+221 77 123 45 67',
          customerName: 'Awa Diop',
          pointsBalance: 820,
          lifetimePoints: 820,
          tier: 'argent',
          visitsCount: 4,
          lastActivityAt: yesterdayClose,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(loyaltyTransactions)
      .values([
        {
          id: '77776411-1111-4777-8777-111111111101',
          establishmentId: SEED_IDS.establishments.palmier,
          accountId: SEED_IDS.loyaltyAccounts.palmierClaireVip,
          orderId: SEED_IDS.orders.palmierDineInConfirmed,
          reservationId: SEED_IDS.reservations.palmierTableConfirmed,
          actorUserId: SEED_IDS.users.palmierManager,
          txType: 'earn',
          pointsDelta: 1180,
          balanceAfter: 1180,
          reason: 'Dîner table lagune & séjour Suite Présidentielle',
        },
        {
          id: '77776411-1111-4777-8777-111111111102',
          establishmentId: SEED_IDS.establishments.palmier,
          accountId: SEED_IDS.loyaltyAccounts.palmierClaireVip,
          orderId: null,
          reservationId: null,
          actorUserId: SEED_IDS.users.palmierManager,
          txType: 'bonus',
          pointsDelta: 1000,
          balanceAfter: 2180,
          reason: 'Bonus membre Or anniversaire Atrium',
        },
        {
          id: '77776411-1111-4777-8777-111111111103',
          establishmentId: SEED_IDS.establishments.palmier,
          accountId: SEED_IDS.loyaltyAccounts.palmierClaireVip,
          orderId: null,
          reservationId: null,
          actorUserId: SEED_IDS.users.palmierManager,
          txType: 'redeem',
          pointsDelta: -500,
          balanceAfter: 1680,
          reason: 'Échange cocktail signature offert',
        },
        {
          id: '88886411-2222-4888-8888-222222222201',
          establishmentId: SEED_IDS.establishments.escale,
          accountId: SEED_IDS.loyaltyAccounts.escaleAwaSilver,
          orderId: SEED_IDS.orders.escaleDineInConfirmed,
          reservationId: null,
          actorUserId: SEED_IDS.users.escaleOwner,
          txType: 'earn',
          pointsDelta: 820,
          balanceAfter: 820,
          reason: 'Commande terrasse Almadies',
        },
      ])
      .onConflictDoNothing();

    // Phase 6.3 — Abonnements SaaS & clé API publique de démonstration (SHA-256 uniquement)
    const subscriptionPeriodEnd = new Date(
      now.getTime() + 30 * 24 * 3600_000
    );

    await tx
      .insert(subscriptions)
      .values([
        {
          id: SEED_IDS.subscriptions.palmier,
          establishmentId: SEED_IDS.establishments.palmier,
          plan: 'premium_3d',
          billingCycle: 'monthly',
          status: 'active',
          monthlyPriceMinor: 119000,
          currency: 'XOF',
          billingEmail: 'facturation@palmierdor.example',
          whiteLabelEnabled: true,
          publicApiEnabled: true,
          currentPeriodStart: now,
          currentPeriodEnd: subscriptionPeriodEnd,
          cancelAtPeriodEnd: false,
        },
        {
          id: SEED_IDS.subscriptions.escale,
          establishmentId: SEED_IDS.establishments.escale,
          plan: 'pro',
          billingCycle: 'monthly',
          status: 'active',
          monthlyPriceMinor: 59000,
          currency: 'XOF',
          billingEmail: 'direction@escalelagune.example',
          whiteLabelEnabled: false,
          publicApiEnabled: false,
          currentPeriodStart: now,
          currentPeriodEnd: subscriptionPeriodEnd,
          cancelAtPeriodEnd: false,
        },
      ])
      .onConflictDoNothing();

    const demoApiKeyHash = crypto
      .createHash('sha256')
      .update(SEED_DEMO_PUBLIC_API_KEY)
      .digest('hex');

    await tx
      .insert(apiKeys)
      .values([
        {
          id: SEED_IDS.apiKeys.palmierDemoPublic,
          establishmentId: SEED_IDS.establishments.palmier,
          createdByUserId: SEED_IDS.users.palmierOwner,
          name: 'Portail web Palmier (démo)',
          keyPrefix: SEED_DEMO_PUBLIC_API_KEY.slice(0, 14),
          keyHash: demoApiKeyHash,
          scopesJson: ['catalog:read', 'spatial:read'],
          isActive: true,
          lastUsedAt: yesterdayClose,
          expiresAt: null,
          revokedAt: null,
        },
      ])
      .onConflictDoNothing();
  });

  await ensureSeededPanoramaAssets();
  await ensureSeededSpatialAssets();
}

async function ensureSeededPanoramaAssets(): Promise<void> {
  const storage = getStorageAdapter();
  const demoAssets = [
    {
      keys: {
        fallbackKey: 'palmier/lobby/fallback.webp',
        thumbnailKey: 'palmier/lobby/thumb.webp',
        previewKey: 'palmier/lobby/preview-2k.webp',
        fullKey: 'palmier/lobby/full-8k.webp',
      },
      colors: {
        skyColor: '#2c3e50',
        accentColor: '#d9b26f',
        floorColor: '#6d4c3d',
      },
    },
    {
      keys: {
        fallbackKey: 'palmier/suite/fallback.webp',
        thumbnailKey: 'palmier/suite/thumb.webp',
        previewKey: 'palmier/suite/preview-2k.webp',
        fullKey: 'palmier/suite/full-8k.webp',
      },
      colors: {
        skyColor: '#1f4e5f',
        accentColor: '#e0c097',
        floorColor: '#5c4d3c',
      },
    },
    {
      keys: {
        fallbackKey: 'escale/lounge/fallback.webp',
        thumbnailKey: 'escale/lounge/thumb.webp',
        previewKey: 'escale/lounge/preview-2k.webp',
        fullKey: 'escale/lounge/full-6k.webp',
      },
      colors: {
        skyColor: '#1d2b2a',
        accentColor: '#c97b4b',
        floorColor: '#3a2e28',
      },
    },
    {
      keys: {
        fallbackKey: 'escale/dining/fallback.webp',
        thumbnailKey: 'escale/dining/thumb.webp',
        previewKey: 'escale/dining/preview-2k.webp',
        fullKey: 'escale/dining/full-6k.webp',
      },
      colors: {
        skyColor: '#2c2233',
        accentColor: '#d49a6a',
        floorColor: '#463730',
      },
    },
  ];

  for (const item of demoAssets) {
    if (await storage.exists(item.keys.thumbnailKey)) {
      continue;
    }
    const synthetic = await generateSyntheticEquirectangularImage({
      width: 2048,
      height: 1024,
      ...item.colors,
    });
    await processAndStorePanorama(synthetic, item.keys, storage);
  }
}

async function ensureSeededSpatialAssets(): Promise<void> {
  const storage = getStorageAdapter();
  const assets: Array<{
    key: string;
    contentType: string;
    build: () => Buffer;
  }> = [
    {
      key: 'palmier/3d/pavilion-mobile.glb',
      contentType: 'model/gltf-binary',
      build: () => generateDemoBinaryGlbBuffer(),
    },
    {
      key: 'escale/3d/terrace-scan.ply',
      contentType: 'application/x-ply',
      build: () => generateDemoBinaryPlyScanBuffer(900),
    },
    {
      key: 'escale/3d/terrace-scan-mobile.ply',
      contentType: 'application/x-ply',
      build: () => generateDemoBinaryPlyScanBuffer(260),
    },
  ];

  for (const item of assets) {
    const body = item.build();
    const existing = await storage.getObject(item.key);
    if (existing && existing.body.length === body.length) {
      continue;
    }
    await storage.putObject({
      key: item.key,
      body,
      contentType: item.contentType,
    });
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  runSeed()
    .then(async () => {
      await closeDbConnections();
      console.log('Données de démonstration Quantis Atrium insérées.');
    })
    .catch(async (error: unknown) => {
      await closeDbConnections();
      console.error('Échec du seed :', error);
      process.exitCode = 1;
    });
}

