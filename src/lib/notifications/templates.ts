import type { PaymentProvider } from '@/db/schema/enums';
import { formatDateRangeFr } from '@/lib/date';
import { formatMoney } from '@/lib/money';
import type { CurrencyCode } from '@/db/schema/enums';

export type FrenchNotificationTemplateKey =
  | 'order_confirmed_fr'
  | 'order_ready_fr'
  | 'reservation_received_fr'
  | 'reservation_confirmed_fr'
  | 'payment_succeeded_fr'
  | 'delivery_assigned_fr'
  | 'delivery_en_route_fr'
  | 'delivery_delivered_fr';

const PROVIDER_LABELS_FR: Record<PaymentProvider, string> = {
  orange_money: 'Orange Money',
  moov_money: 'Moov Money',
  wave: 'Wave',
  card: 'Carte bancaire',
  cash_on_site: 'Paiement sur place',
};

export function getProviderLabelFr(provider: PaymentProvider): string {
  return PROVIDER_LABELS_FR[provider];
}

export function renderOrderConfirmedMessage(params: {
  establishmentName: string;
  orderNumber: string;
  totalMinor: number;
  currency: CurrencyCode;
}): { templateKey: FrenchNotificationTemplateKey; message: string } {
  const total = formatMoney(params.totalMinor, params.currency);
  return {
    templateKey: 'order_confirmed_fr',
    message: `Quantis Atrium · ${params.establishmentName} : Votre commande ${params.orderNumber} (${total}) est confirmée et transmise en cuisine.`,
  };
}

export function renderOrderReadyMessage(params: {
  establishmentName: string;
  orderNumber: string;
}): { templateKey: FrenchNotificationTemplateKey; message: string } {
  return {
    templateKey: 'order_ready_fr',
    message: `Quantis Atrium · ${params.establishmentName} : Bonne nouvelle ! Votre commande ${params.orderNumber} est prête.`,
  };
}

export function renderReservationReceivedMessage(params: {
  establishmentName: string;
  reservationCode: string;
  startsAtIso: string;
  endsAtIso: string;
}): { templateKey: FrenchNotificationTemplateKey; message: string } {
  const windowLabel = formatDateRangeFr(params.startsAtIso, params.endsAtIso);
  return {
    templateKey: 'reservation_received_fr',
    message: `Quantis Atrium · ${params.establishmentName} : Votre demande de réservation ${params.reservationCode} (${windowLabel}) est bien enregistrée.`,
  };
}

export function renderReservationConfirmedMessage(params: {
  establishmentName: string;
  reservationCode: string;
  startsAtIso: string;
  endsAtIso: string;
}): { templateKey: FrenchNotificationTemplateKey; message: string } {
  const windowLabel = formatDateRangeFr(params.startsAtIso, params.endsAtIso);
  return {
    templateKey: 'reservation_confirmed_fr',
    message: `Quantis Atrium · ${params.establishmentName} : Votre réservation ${params.reservationCode} (${windowLabel}) est confirmée.`,
  };
}

export function renderPaymentSucceededMessage(params: {
  establishmentName: string;
  amountMinor: number;
  currency: CurrencyCode;
  provider: PaymentProvider;
  providerReference: string;
}): { templateKey: FrenchNotificationTemplateKey; message: string } {
  const amount = formatMoney(params.amountMinor, params.currency);
  const providerLabel = getProviderLabelFr(params.provider);
  return {
    templateKey: 'payment_succeeded_fr',
    message: `Quantis Atrium · ${params.establishmentName} : Paiement de ${amount} via ${providerLabel} confirmé (réf. ${params.providerReference}).`,
  };
}

export function renderDeliveryAssignedMessage(params: {
  establishmentName: string;
  orderNumber: string;
  driverName: string;
}): { templateKey: FrenchNotificationTemplateKey; message: string } {
  return {
    templateKey: 'delivery_assigned_fr',
    message: `Quantis Atrium · ${params.establishmentName} : Votre commande ${params.orderNumber} a été confiée au livreur ${params.driverName}. Conservez votre code secret pour la remise.`,
  };
}

export function renderDeliveryEnRouteMessage(params: {
  establishmentName: string;
  orderNumber: string;
  driverName: string;
  estimatedMinutes: number;
}): { templateKey: FrenchNotificationTemplateKey; message: string } {
  return {
    templateKey: 'delivery_en_route_fr',
    message: `Quantis Atrium · ${params.establishmentName} : ${params.driverName} est en route avec votre commande ${params.orderNumber} (arrivée estimée ~${params.estimatedMinutes} min).`,
  };
}

export function renderDeliveryDeliveredMessage(params: {
  establishmentName: string;
  orderNumber: string;
}): { templateKey: FrenchNotificationTemplateKey; message: string } {
  return {
    templateKey: 'delivery_delivered_fr',
    message: `Quantis Atrium · ${params.establishmentName} : Votre commande ${params.orderNumber} vient d'être livrée. Bon appétit !`,
  };
}

