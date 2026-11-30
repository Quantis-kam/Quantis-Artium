import type { ReservationStatus } from '@/db/schema/enums';

export function formatDateToLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDateRangeFr(startIso: string, endIso: string): string {
  const fmt = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return `${fmt.format(new Date(startIso))} → ${fmt.format(new Date(endIso))}`;
}

export function formatShortDateFr(dateIso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(dateIso));
}

export function getReservationStatusBadgeClasses(
  status: ReservationStatus
): string {
  switch (status) {
    case 'pending':
      return 'bg-[#f5ebd8] text-[#8b6429]';
    case 'confirmed':
      return 'bg-[#e6f4ef] text-[#176b54]';
    case 'seated_or_checked_in':
      return 'bg-[#176b54] text-white';
    case 'completed':
      return 'bg-[#ece6db] text-[#5a6270]';
    case 'cancelled':
    case 'no_show':
      return 'bg-red-100 text-red-700';
  }
}

