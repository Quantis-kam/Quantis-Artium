/**
 * Vérifie le pont temps réel PostgreSQL (LISTEN/NOTIFY) :
 *   REALTIME_DRIVER=postgres npx tsx scripts/check-realtime.ts
 */
import { randomUUID } from 'node:crypto';
import { getSqlClient } from '../src/db';
import { emitKitchenEvent, subscribeKitchenEvents } from '../src/lib/realtime/kitchen-bus';

async function main(): Promise<void> {
  const establishmentId = randomUUID();
  const received = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Aucun événement reçu en 5 s.')), 5000);
    subscribeKitchenEvents(establishmentId, (event) => {
      clearTimeout(timer);
      resolve(event.orderNumber);
    });
  });
  // Laisser à LISTEN le temps de s'établir
  await new Promise((r) => setTimeout(r, 1000));
  emitKitchenEvent({
    type: 'order.created',
    establishmentId,
    orderId: randomUUID(),
    orderNumber: 'TEST-001',
    status: 'confirmed',
    timestamp: new Date().toISOString(),
  });
  console.log(`Événement reçu : ${await received} (pilote ${process.env.REALTIME_DRIVER ?? 'auto'})`);
  await getSqlClient().end({ timeout: 2 });
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
