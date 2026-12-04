import { EventEmitter } from 'node:events';
import type { DeliveryStatus } from '@/db/schema/enums';
import { ensureRealtimeListener, publishRealtime } from './pg-bridge';

export interface DeliveryBusEvent {
  type: 'delivery.updated';
  establishmentId: string;
  deliveryId: string;
  orderId: string;
  status: DeliveryStatus;
  driverName: string | null;
  driverLat: number | null;
  driverLng: number | null;
  locationUpdatedAt: string | null;
  timestamp: string;
}

const globalForDelivery = globalThis as unknown as {
  __quantisDeliveryBus?: EventEmitter;
};

function getDeliveryBus(): EventEmitter {
  if (!globalForDelivery.__quantisDeliveryBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(300);
    globalForDelivery.__quantisDeliveryBus = emitter;
  }
  return globalForDelivery.__quantisDeliveryBus;
}

function channelForEstablishment(establishmentId: string): string {
  return `delivery:est:${establishmentId}`;
}

function channelForOrder(orderId: string): string {
  return `delivery:order:${orderId}`;
}

function deliverLocally(event: DeliveryBusEvent): void {
  const bus = getDeliveryBus();
  bus.emit(channelForEstablishment(event.establishmentId), event);
  bus.emit(channelForOrder(event.orderId), event);
}

export function emitDeliveryEvent(event: DeliveryBusEvent): void {
  publishRealtime('quantis_delivery', event, deliverLocally);
}

export function subscribeDeliveryEventsForEstablishment(
  establishmentId: string,
  listener: (event: DeliveryBusEvent) => void
): () => void {
  ensureRealtimeListener('quantis_delivery', deliverLocally);
  const bus = getDeliveryBus();
  const channel = channelForEstablishment(establishmentId);
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}

export function subscribeDeliveryEventsForOrder(
  orderId: string,
  listener: (event: DeliveryBusEvent) => void
): () => void {
  ensureRealtimeListener('quantis_delivery', deliverLocally);
  const bus = getDeliveryBus();
  const channel = channelForOrder(orderId);
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}

