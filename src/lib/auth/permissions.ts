import type { MemberRole } from '@/db/schema/enums';

export type Permission =
  | 'establishment:read'
  | 'establishment:update'
  | 'establishment:billing'
  | 'members:read'
  | 'members:manage_staff'
  | 'members:manage_managers'
  | 'tours:read_draft'
  | 'tours:write'
  | 'tours:publish'
  | 'tours:delete'
  | 'capture_requests:create'
  | 'capture_requests:read'
  | 'audit:read'
  | 'menu:read'
  | 'menu:write'
  | 'orders:read'
  | 'orders:manage'
  | 'kitchen:view'
  | 'reservations:read'
  | 'reservations:manage'
  | 'payments:read'
  | 'payments:refund'
  | 'notifications:read'
  | 'reviews:read'
  | 'reviews:moderate'
  | 'delivery:read'
  | 'delivery:manage'
  | 'delivery:courier'
  | 'spatial:read'
  | 'spatial:write'
  | 'spatial:publish'
  | 'inventory:read'
  | 'inventory:manage'
  | 'cashier:read'
  | 'cashier:manage'
  | 'schedule:read'
  | 'schedule:manage'
  | 'loyalty:read'
  | 'loyalty:manage'
  | 'analytics:read'
  | 'api_keys:read'
  | 'api_keys:manage';

const ROLE_PERMISSIONS: Record<MemberRole, readonly Permission[]> = {
  owner: [
    'establishment:read',
    'establishment:update',
    'establishment:billing',
    'members:read',
    'members:manage_staff',
    'members:manage_managers',
    'tours:read_draft',
    'tours:write',
    'tours:publish',
    'tours:delete',
    'capture_requests:create',
    'capture_requests:read',
    'audit:read',
    'menu:read',
    'menu:write',
    'orders:read',
    'orders:manage',
    'kitchen:view',
    'reservations:read',
    'reservations:manage',
    'payments:read',
    'payments:refund',
    'notifications:read',
    'reviews:read',
    'reviews:moderate',
    'delivery:read',
    'delivery:manage',
    'delivery:courier',
    'spatial:read',
    'spatial:write',
    'spatial:publish',
    'inventory:read',
    'inventory:manage',
    'cashier:read',
    'cashier:manage',
    'schedule:read',
    'schedule:manage',
    'loyalty:read',
    'loyalty:manage',
    'analytics:read',
    'api_keys:read',
    'api_keys:manage',
  ],
  manager: [
    'establishment:read',
    'establishment:update',
    'members:read',
    'members:manage_staff',
    'tours:read_draft',
    'tours:write',
    'tours:publish',
    'capture_requests:create',
    'capture_requests:read',
    'audit:read',
    'menu:read',
    'menu:write',
    'orders:read',
    'orders:manage',
    'kitchen:view',
    'reservations:read',
    'reservations:manage',
    'payments:read',
    'notifications:read',
    'reviews:read',
    'reviews:moderate',
    'delivery:read',
    'delivery:manage',
    'delivery:courier',
    'spatial:read',
    'spatial:write',
    'spatial:publish',
    'inventory:read',
    'inventory:manage',
    'cashier:read',
    'cashier:manage',
    'schedule:read',
    'schedule:manage',
    'loyalty:read',
    'loyalty:manage',
    'analytics:read',
    'api_keys:read',
  ],
  staff: [
    'establishment:read',
    'tours:read_draft',
    'tours:write',
    'capture_requests:create',
    'capture_requests:read',
    'menu:read',
    'orders:read',
    'orders:manage',
    'kitchen:view',
    'reservations:read',
    'reservations:manage',
    'reviews:read',
    'delivery:read',
    'delivery:courier',
    'spatial:read',
    'spatial:write',
    'inventory:read',
    'cashier:read',
    'schedule:read',
    'loyalty:read',
  ],
  client: ['establishment:read', 'capture_requests:create', 'menu:read'],
};

const ROLE_WEIGHT: Record<MemberRole, number> = {
  owner: 40,
  manager: 30,
  staff: 20,
  client: 10,
};

export function getPermissionsForRole(role: MemberRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(role: MemberRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function assertPermission(role: MemberRole, permission: Permission): void {
  if (!hasPermission(role, permission)) {
    throw new Error(`Permission refusée (${role} -> ${permission})`);
  }
}

/**
 * Un propriétaire peut gérer tous les rôles.
 * Un gérant ne peut gérer que les rôles strictement inférieurs (staff et client).
 */
export function canManageMemberRole(
  actorRole: MemberRole,
  targetRole: MemberRole
): boolean {
  if (actorRole === 'owner') {
    return true;
  }
  if (actorRole === 'manager') {
    return ROLE_WEIGHT[targetRole] < ROLE_WEIGHT[actorRole];
  }
  return false;
}

export function isStaffRole(role: MemberRole): boolean {
  return role === 'owner' || role === 'manager' || role === 'staff';
}

export const ALL_MEMBER_ROLES: readonly MemberRole[] = [
  'owner',
  'manager',
  'staff',
  'client',
];

