import type { ReservationStatus } from '@/db/schema/enums';

export const BLOCKING_RESERVATION_STATUSES: readonly ReservationStatus[] = [
  'pending',
  'confirmed',
  'seated_or_checked_in',
];

export const RESERVATION_STATUS_TRANSITIONS: Record<
  ReservationStatus,
  readonly ReservationStatus[]
> = {
  pending: ['confirmed', 'seated_or_checked_in', 'cancelled'],
  confirmed: ['seated_or_checked_in', 'completed', 'cancelled', 'no_show'],
  seated_or_checked_in: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  no_show: [],
};

export function canTransitionReservationStatus(
  from: ReservationStatus,
  to: ReservationStatus
): boolean {
  if (from === to) {
    return false;
  }
  return RESERVATION_STATUS_TRANSITIONS[from].includes(to);
}

export function getNextReservationActionStatus(
  current: ReservationStatus
): ReservationStatus | null {
  switch (current) {
    case 'pending':
      return 'confirmed';
    case 'confirmed':
      return 'seated_or_checked_in';
    case 'seated_or_checked_in':
      return 'completed';
    case 'completed':
    case 'cancelled':
    case 'no_show':
      return null;
  }
}

export function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date
): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}

