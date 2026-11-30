import { describe, expect, it } from 'vitest';
import { getDictionary } from '@/i18n';
import { ALL_MEMBER_ROLES, getPermissionsForRole } from '@/lib/auth/permissions';
import {
  ALL_HOTSPOT_KINDS,
  ALL_ROOM_CATEGORIES,
} from '@/lib/tours/schemas';

describe('Dictionnaire i18n français (src/i18n/fr.json)', () => {
  it('contient les libellés de tous les rôles, permissions RBAC, pièces et types de points cliquables', () => {
    const dict = getDictionary('fr');

    for (const role of ALL_MEMBER_ROLES) {
      expect(dict.rolesSection.roleLabels[role]).toBeTruthy();
      for (const perm of getPermissionsForRole(role)) {
        expect(dict.rolesSection.permissionLabels[perm]).toBeTruthy();
      }
    }

    for (const category of ALL_ROOM_CATEGORIES) {
      expect(dict.workspace.scenes.roomCategories[category]).toBeTruthy();
    }

    for (const kind of ALL_HOTSPOT_KINDS) {
      expect(dict.workspace.editor.kinds[kind]).toBeTruthy();
    }

    for (const status of [
      'pending',
      'contacted',
      'scheduled',
      'captured',
      'cancelled',
    ] as const) {
      expect(dict.captureRequest.statusLabels[status]).toBeTruthy();
    }

    for (const orderStatus of [
      'pending_payment',
      'confirmed',
      'preparing',
      'ready',
      'served',
      'cancelled',
    ] as const) {
      expect(dict.publicMenu.statusLabels[orderStatus]).toBeTruthy();
      expect(dict.kitchenWorkspace.statusLabels[orderStatus]).toBeTruthy();
    }

    for (const kind of ['table', 'room', 'suite', 'lounge'] as const) {
      expect(dict.reservationsWorkspace.kindLabels[kind]).toBeTruthy();
      expect(dict.publicBooking.kindLabels[kind]).toBeTruthy();
    }

    for (const rsvStatus of [
      'pending',
      'confirmed',
      'seated_or_checked_in',
      'completed',
      'cancelled',
      'no_show',
    ] as const) {
      expect(dict.reservationsWorkspace.statusLabels[rsvStatus]).toBeTruthy();
      expect(dict.publicBooking.statusLabels[rsvStatus]).toBeTruthy();
    }

    for (const provider of [
      'orange_money',
      'moov_money',
      'wave',
      'card',
      'cash_on_site',
    ] as const) {
      expect(dict.publicMenu.paymentProviders[provider]).toBeTruthy();
      expect(dict.publicBooking.paymentProviders[provider]).toBeTruthy();
      expect(dict.paymentsCheckout.providerLabels[provider]).toBeTruthy();
      expect(dict.paymentsWorkspace.providerLabels[provider]).toBeTruthy();
    }

    for (const payStatus of [
      'pending',
      'processing',
      'succeeded',
      'failed',
      'cancelled',
      'refunded',
    ] as const) {
      expect(dict.paymentsCheckout.statusLabels[payStatus]).toBeTruthy();
      expect(dict.paymentsWorkspace.statusLabels[payStatus]).toBeTruthy();
    }

    for (const channel of ['whatsapp', 'sms', 'email'] as const) {
      expect(dict.paymentsWorkspace.channelLabels[channel]).toBeTruthy();
    }

    for (const notifStatus of ['queued', 'sent', 'delivered', 'failed'] as const) {
      expect(
        dict.paymentsWorkspace.notificationStatusLabels[notifStatus]
      ).toBeTruthy();
    }

    for (const level of ['scan_3d', 'model_3d'] as const) {
      expect(dict.spatial3d.levelLabels[level]).toBeTruthy();
    }
    for (const format of [
      'procedural_plan',
      'glb',
      'gltf',
      'ply',
      'splat',
    ] as const) {
      expect(dict.spatial3d.formatLabels[format]).toBeTruthy();
    }
    for (const pinKind of [
      'resource',
      'menu_spot',
      'camera_preset',
      'info',
    ] as const) {
      expect(dict.spatial3d.pinKindLabels[pinKind]).toBeTruthy();
    }

    for (const shape of ['beacon', 'table_round', 'table_rect', 'bed'] as const) {
      expect(dict.spatialWorkspace.pinShapes[shape]).toBeTruthy();
    }
    expect(dict.directory.badge3dScan).toBeTruthy();
    expect(dict.directory.badge3dPlan).toBeTruthy();
    expect(dict.directory.open3dCta).toBeTruthy();
    expect(dict.public3dPage.badge).toBeTruthy();
    expect(dict.publicBooking.visual3dToggleOpen).toBeTruthy();

    for (const unit of ['unit', 'kg', 'l', 'bottle', 'pack'] as const) {
      expect(dict.operationsWorkspace.unitLabels[unit]).toBeTruthy();
    }
    for (const mvt of [
      'restock',
      'sale_deduction',
      'adjustment',
      'waste',
    ] as const) {
      expect(dict.operationsWorkspace.movementLabels[mvt]).toBeTruthy();
    }
    for (const st of [
      'salle',
      'cuisine',
      'accueil',
      'livraison',
      'management',
    ] as const) {
      expect(dict.operationsWorkspace.stationLabels[st]).toBeTruthy();
    }
    for (const ss of ['scheduled', 'confirmed', 'completed', 'absent'] as const) {
      expect(dict.operationsWorkspace.shiftStatusLabels[ss]).toBeTruthy();
    }

    for (const tier of ['bronze', 'argent', 'or', 'platine'] as const) {
      expect(dict.loyaltyWorkspace.tierLabels[tier]).toBeTruthy();
    }
    for (const txType of ['earn', 'bonus', 'redeem', 'adjustment'] as const) {
      expect(dict.loyaltyWorkspace.txTypeLabels[txType]).toBeTruthy();
    }
    expect(dict.analyticsWorkspace.dailyChartTitle).toBeTruthy();
    expect(dict.analyticsWorkspace.serviceModeLabels.dine_in).toBeTruthy();

    for (const plan of ['essentiel', 'pro', 'premium_3d', 'groupe'] as const) {
      expect(dict.platformWorkspace.planTitles[plan]).toBeTruthy();
      expect(dict.platformWorkspace.planDescriptions[plan]).toBeTruthy();
    }
    for (const subStatus of [
      'trial',
      'active',
      'past_due',
      'cancelled',
    ] as const) {
      expect(dict.platformWorkspace.statusLabels[subStatus]).toBeTruthy();
    }
    for (const scope of ['catalog:read', 'spatial:read'] as const) {
      expect(dict.platformWorkspace.scopeLabels[scope]).toBeTruthy();
    }
    for (const expiry of ['never', 'd30', 'd90', 'd365'] as const) {
      expect(dict.platformWorkspace.apiExpiryOptions[expiry]).toBeTruthy();
    }
    expect(dict.platformWorkspace.oneTimeSecretTitle).toBeTruthy();
    expect(dict.platformWorkspace.curlDocsTitle).toBeTruthy();
    expect(dict.platformWorkspace.featureMultiEstablishmentIncluded).toBeTruthy();
    expect(dict.workspace.multiEstablishment.newButton).toBeTruthy();
    expect(dict.pwa.offlineTitle).toBeTruthy();
    expect(dict.pwa.retryButton).toBeTruthy();
    expect(dict.landing.heroHeadlineStart).toBeTruthy();
    expect(dict.landing.journeyStep1Title).toBeTruthy();
    expect(dict.landing.pricingTitle).toBeTruthy();
    expect(dict.authShowcase.title).toBeTruthy();
    expect(dict.captureShowcase.title).toBeTruthy();
    expect(dict.workspaceShell.cockpitLabel).toBeTruthy();
    expect(dict.workspaceShell.navOverview).toBeTruthy();
    expect(dict.guestNav.profileLink).toBeTruthy();
    expect(dict.guestIdentity.expressCardTitle).toBeTruthy();
    expect(dict.clientConcierge.profileCardTitle).toBeTruthy();
    expect(dict.workspace.poles.immersiveTitle).toBeTruthy();
    expect(dict.workspace.kpis.revenue30dLabel).toBeTruthy();
    expect(dict.footer.description).toBeTruthy();
  });
});

