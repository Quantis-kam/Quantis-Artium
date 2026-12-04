import { EventEmitter } from 'node:events';
import type { OrderStatus } from '@/db/schema/enums';
import { ensureRealtimeListener, publishRealtime } from './pg-bridge';

export interface KitchenBusEvent {
  type: 'order.created' | 'order.updated';
  establishmentId: string;
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  timestamp: string;
}

const globalForKitchen = globalThis as unknown as {
  __quantisKitchenBus?: EventEmitter;
};

function getKitchenBus(): EventEmitter {
  if (!globalForKitchen.__quantisKitchenBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForKitchen.__quantisKitchenBus = emitter;
  }
  return globalForKitchen.__quantisKitchenBus;
}

function channelForEstablishment(establishmentId: string): string {
  return `kitchen:${establishmentId}`;
}

function deliverLocally(event: KitchenBusEvent): void {
  getKitchenBus().emit(channelForEstablishment(event.establishmentId), event);
}

export function emitKitchenEvent(event: KitchenBusEvent): void {
  publishRealtime('quantis_kitchen', event, deliverLocally);
}

export function subscribeKitchenEvents(
  establishmentId: string,
  listener: (event: KitchenBusEvent) => void
): () => void {
  ensureRealtimeListener('quantis_kitchen', deliverLocally);
  const bus = getKitchenBus();
  const channel = channelForEstablishment(establishmentId);
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}

