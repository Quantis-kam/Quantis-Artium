import { describe, expect, it } from 'vitest';
import {
  ALL_MEMBER_ROLES,
  assertPermission,
  canManageMemberRole,
  getPermissionsForRole,
  hasPermission,
  isStaffRole,
} from '@/lib/auth/permissions';

describe('Matrice de permissions multi-établissements (RBAC)', () => {
  it('couvre exactement les 4 rôles attendus en Phase 1', () => {
    expect(ALL_MEMBER_ROLES).toEqual(['owner', 'manager', 'staff', 'client']);
  });

  it('accorde tous les droits au propriétaire (owner)', () => {
    expect(hasPermission('owner', 'establishment:billing')).toBe(true);
    expect(hasPermission('owner', 'members:manage_managers')).toBe(true);
    expect(hasPermission('owner', 'tours:delete')).toBe(true);
    expect(getPermissionsForRole('owner').length).toBeGreaterThanOrEqual(12);
  });

  it('restreint le gérant (manager) sur la facturation et la suppression de visite', () => {
    expect(hasPermission('manager', 'tours:publish')).toBe(true);
    expect(hasPermission('manager', 'members:manage_staff')).toBe(true);
    expect(hasPermission('manager', 'establishment:billing')).toBe(false);
    expect(hasPermission('manager', 'members:manage_managers')).toBe(false);
    expect(hasPermission('manager', 'tours:delete')).toBe(false);
  });

  it('limite le personnel (staff) aux opérations courantes et brouillons', () => {
    expect(hasPermission('staff', 'tours:read_draft')).toBe(true);
    expect(hasPermission('staff', 'tours:write')).toBe(true);
    expect(hasPermission('staff', 'tours:publish')).toBe(false);
    expect(hasPermission('staff', 'members:manage_staff')).toBe(false);
  });

  it('limite le client (client) à la lecture et aux demandes de capture', () => {
    expect(hasPermission('client', 'establishment:read')).toBe(true);
    expect(hasPermission('client', 'capture_requests:create')).toBe(true);
    expect(hasPermission('client', 'tours:read_draft')).toBe(false);
    expect(hasPermission('client', 'tours:write')).toBe(false);
    expect(() => assertPermission('client', 'tours:write')).toThrow(
      /Permission refusée/
    );
  });

  it('applique la hiérarchie de délégation des rôles', () => {
    expect(canManageMemberRole('owner', 'owner')).toBe(true);
    expect(canManageMemberRole('owner', 'manager')).toBe(true);
    expect(canManageMemberRole('manager', 'staff')).toBe(true);
    expect(canManageMemberRole('manager', 'client')).toBe(true);
    expect(canManageMemberRole('manager', 'manager')).toBe(false);
    expect(canManageMemberRole('manager', 'owner')).toBe(false);
    expect(canManageMemberRole('staff', 'client')).toBe(false);
    expect(canManageMemberRole('client', 'client')).toBe(false);
  });

  it('distingue correctement les rôles internes des comptes clients', () => {
    expect(isStaffRole('owner')).toBe(true);
    expect(isStaffRole('manager')).toBe(true);
    expect(isStaffRole('staff')).toBe(true);
    expect(isStaffRole('client')).toBe(false);
  });

  it('applique les permissions Phase 2 (menu, cuisine, réservations, paiements)', () => {
    expect(hasPermission('owner', 'menu:write')).toBe(true);
    expect(hasPermission('owner', 'payments:refund')).toBe(true);
    expect(hasPermission('manager', 'menu:write')).toBe(true);
    expect(hasPermission('manager', 'payments:refund')).toBe(false);
    expect(hasPermission('staff', 'kitchen:view')).toBe(true);
    expect(hasPermission('staff', 'orders:manage')).toBe(true);
    expect(hasPermission('staff', 'menu:write')).toBe(false);
    expect(hasPermission('client', 'menu:read')).toBe(true);
    expect(hasPermission('client', 'kitchen:view')).toBe(false);
  });

  it('applique les permissions Phase 3 sur les avis clients (reviews)', () => {
    expect(hasPermission('owner', 'reviews:read')).toBe(true);
    expect(hasPermission('owner', 'reviews:moderate')).toBe(true);
    expect(hasPermission('manager', 'reviews:read')).toBe(true);
    expect(hasPermission('manager', 'reviews:moderate')).toBe(true);
    expect(hasPermission('staff', 'reviews:read')).toBe(true);
    expect(hasPermission('staff', 'reviews:moderate')).toBe(false);
    expect(hasPermission('client', 'reviews:read')).toBe(false);
    expect(hasPermission('client', 'reviews:moderate')).toBe(false);
  });

  it('applique les permissions Phase 4 sur la livraison (zones, répartition, livreur)', () => {
    expect(hasPermission('owner', 'delivery:read')).toBe(true);
    expect(hasPermission('owner', 'delivery:manage')).toBe(true);
    expect(hasPermission('owner', 'delivery:courier')).toBe(true);
    expect(hasPermission('manager', 'delivery:read')).toBe(true);
    expect(hasPermission('manager', 'delivery:manage')).toBe(true);
    expect(hasPermission('manager', 'delivery:courier')).toBe(true);
    expect(hasPermission('staff', 'delivery:read')).toBe(true);
    expect(hasPermission('staff', 'delivery:courier')).toBe(true);
    expect(hasPermission('staff', 'delivery:manage')).toBe(false);
    expect(hasPermission('client', 'delivery:read')).toBe(false);
    expect(hasPermission('client', 'delivery:courier')).toBe(false);
  });

  it('applique les permissions Phase 5 sur les espaces 3D immersifs', () => {
    expect(hasPermission('owner', 'spatial:read')).toBe(true);
    expect(hasPermission('owner', 'spatial:write')).toBe(true);
    expect(hasPermission('owner', 'spatial:publish')).toBe(true);
    expect(hasPermission('manager', 'spatial:read')).toBe(true);
    expect(hasPermission('manager', 'spatial:write')).toBe(true);
    expect(hasPermission('manager', 'spatial:publish')).toBe(true);
    expect(hasPermission('staff', 'spatial:read')).toBe(true);
    expect(hasPermission('staff', 'spatial:write')).toBe(true);
    expect(hasPermission('staff', 'spatial:publish')).toBe(false);
    expect(hasPermission('client', 'spatial:read')).toBe(false);
    expect(hasPermission('client', 'spatial:write')).toBe(false);
  });

  it('applique les permissions Phase 6.1 sur les stocks, la caisse et le planning', () => {
    expect(hasPermission('owner', 'inventory:manage')).toBe(true);
    expect(hasPermission('owner', 'cashier:manage')).toBe(true);
    expect(hasPermission('owner', 'schedule:manage')).toBe(true);
    expect(hasPermission('manager', 'inventory:manage')).toBe(true);
    expect(hasPermission('manager', 'cashier:manage')).toBe(true);
    expect(hasPermission('manager', 'schedule:manage')).toBe(true);
    expect(hasPermission('staff', 'inventory:read')).toBe(true);
    expect(hasPermission('staff', 'cashier:read')).toBe(true);
    expect(hasPermission('staff', 'schedule:read')).toBe(true);
    expect(hasPermission('staff', 'inventory:manage')).toBe(false);
    expect(hasPermission('staff', 'cashier:manage')).toBe(false);
    expect(hasPermission('staff', 'schedule:manage')).toBe(false);
    expect(hasPermission('client', 'inventory:read')).toBe(false);
    expect(hasPermission('client', 'cashier:read')).toBe(false);
    expect(hasPermission('client', 'schedule:read')).toBe(false);
  });

  it('applique les permissions Phase 6.2 sur la fidélité et les statistiques KPI', () => {
    expect(hasPermission('owner', 'loyalty:manage')).toBe(true);
    expect(hasPermission('owner', 'analytics:read')).toBe(true);
    expect(hasPermission('manager', 'loyalty:manage')).toBe(true);
    expect(hasPermission('manager', 'analytics:read')).toBe(true);
    expect(hasPermission('staff', 'loyalty:read')).toBe(true);
    expect(hasPermission('staff', 'loyalty:manage')).toBe(false);
    expect(hasPermission('staff', 'analytics:read')).toBe(false);
    expect(hasPermission('staff', 'api_keys:read')).toBe(false);
    expect(hasPermission('staff', 'api_keys:manage')).toBe(false);
    expect(hasPermission('manager', 'api_keys:read')).toBe(true);
    expect(hasPermission('manager', 'api_keys:manage')).toBe(false);
    expect(hasPermission('manager', 'establishment:billing')).toBe(false);
    expect(hasPermission('owner', 'api_keys:read')).toBe(true);
    expect(hasPermission('owner', 'api_keys:manage')).toBe(true);
    expect(hasPermission('owner', 'establishment:billing')).toBe(true);
    expect(hasPermission('client', 'loyalty:read')).toBe(false);
    expect(hasPermission('client', 'analytics:read')).toBe(false);
    expect(hasPermission('client', 'api_keys:read')).toBe(false);
  });
});

