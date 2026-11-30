import { EventEmitter } from 'node:events';
import type { OrderStatus } from '@/db/schema/enums';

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

export function emitKitchenEvent(event: KitchenBusEvent): void {
  getKitchenBus().emit(channelForEstablishment(event.establishmentId), event);
}

export function subscribeKitchenEvents(
  establishmentId: string,
  listener: (event: KitchenBusEvent) => void
): () => void {
  const bus = getKitchenBus();
  const channel = channelForEstablishment(establishmentId);
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}

