import type { DeliveryRunView } from '@/db/repositories/delivery';
import type {
  CurrencyCode,
  DeliveryStatus,
  DeliveryVehicle,
  OrderStatus,
} from '@/db/schema/enums';

export interface SerializedDeliveryRun {
  id: string;
  establishmentId: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  orderTotalMinor: number;
  currency: CurrencyCode;
  customerName: string;
  customerPhone: string;
  zoneId: string;
  zoneName: string;
  estimatedMinutes: number;
  driverId: string | null;
  driverUserId: string | null;
  driverName: string | null;
  driverPhone: string | null;
  driverVehicleType: DeliveryVehicle | null;
  status: DeliveryStatus;
  deliveryAddress: string;
  deliveryLandmarks: string | null;
  customerLat: number | null;
  customerLng: number | null;
  driverLat: number | null;
  driverLng: number | null;
  locationUpdatedAt: string | null;
  feeMinor: number;
  proofRecipientName: string | null;
  hasProofPhoto: boolean;
  proofNotes: string | null;
  proofVerifiedOtp: boolean;
  assignedAt: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: Array<{ itemName: string; quantity: number }>;
}

export function serializeDeliveryRun(
  run: DeliveryRunView
): SerializedDeliveryRun {
  return {
    ...run,
    locationUpdatedAt: run.locationUpdatedAt
      ? run.locationUpdatedAt.toISOString()
      : null,
    assignedAt: run.assignedAt ? run.assignedAt.toISOString() : null,
    acceptedAt: run.acceptedAt ? run.acceptedAt.toISOString() : null,
    pickedUpAt: run.pickedUpAt ? run.pickedUpAt.toISOString() : null,
    deliveredAt: run.deliveredAt ? run.deliveredAt.toISOString() : null,
    cancelledAt: run.cancelledAt ? run.cancelledAt.toISOString() : null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
  };
}

