import type { OrderStatus } from '@/db/schema/enums';

export const ACTIVE_KITCHEN_STATUSES: readonly OrderStatus[] = [
  'pending_payment',
  'confirmed',
  'preparing',
  'ready',
];

export const ORDER_STATUS_TRANSITIONS: Record<
  OrderStatus,
  readonly OrderStatus[]
> = {
  pending_payment: ['confirmed', 'preparing', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'cancelled'],
  served: [],
  cancelled: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus
): boolean {
  if (from === to) {
    return false;
  }
  return ORDER_STATUS_TRANSITIONS[from].includes(to);
}

export function getNextKitchenActionStatus(
  current: OrderStatus
): OrderStatus | null {
  switch (current) {
    case 'pending_payment':
      return 'confirmed';
    case 'confirmed':
      return 'preparing';
    case 'preparing':
      return 'ready';
    case 'ready':
      return 'served';
    case 'served':
    case 'cancelled':
      return null;
  }
}

