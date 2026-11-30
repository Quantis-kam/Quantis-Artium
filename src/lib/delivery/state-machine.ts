import type { DeliveryStatus } from '@/db/schema/enums';

export const ACTIVE_DELIVERY_STATUSES: readonly DeliveryStatus[] = [
  'pending_dispatch',
  'assigned',
  'accepted',
  'picked_up',
  'en_route',
];

export const DELIVERY_STATUS_TRANSITIONS: Record<
  DeliveryStatus,
  readonly DeliveryStatus[]
> = {
  pending_dispatch: ['assigned', 'cancelled'],
  assigned: ['accepted', 'pending_dispatch', 'cancelled'],
  accepted: ['picked_up', 'cancelled'],
  picked_up: ['en_route', 'delivered', 'cancelled'],
  en_route: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

export function canTransitionDeliveryStatus(
  from: DeliveryStatus,
  to: DeliveryStatus
): boolean {
  if (from === to) {
    return false;
  }
  return DELIVERY_STATUS_TRANSITIONS[from].includes(to);
}

export function getNextCourierDeliveryStatus(
  current: DeliveryStatus
): DeliveryStatus | null {
  switch (current) {
    case 'assigned':
      return 'accepted';
    case 'accepted':
      return 'picked_up';
    case 'picked_up':
      return 'en_route';
    case 'en_route':
      return 'delivered';
    case 'pending_dispatch':
    case 'delivered':
    case 'cancelled':
      return null;
  }
}

