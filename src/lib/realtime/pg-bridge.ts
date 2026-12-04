import postgres, { type Sql } from 'postgres';
import { getSqlClient } from '@/db';
import { getRealtimeOptions } from '@/db/env';

/**
 * Pont temps réel entre instances via PostgreSQL LISTEN/NOTIFY.
 *
 * En local (un seul processus Node), les bus restent de simples EventEmitter.
 * Sur Vercel, chaque requête peut tourner sur une instance différente : la
 * commande créée par une fonction doit atteindre le flux SSE ouvert sur une
 * autre. Chaque événement est donc publié par NOTIFY, et chaque instance qui a
 * des abonnés écoute le canal sur une connexion directe (LISTEN ne passe pas
 * par un pooler en mode transaction) puis redistribue localement.
 */

export type RealtimeChannel = 'quantis_kitchen' | 'quantis_delivery';

const globalForBridge = globalThis as unknown as {
  __quantisRealtimeListener?: Sql;
  __quantisRealtimeChannels?: Set<RealtimeChannel>;
};

export function isRealtimeBridgeEnabled(): boolean {
  return getRealtimeOptions().driver === 'postgres';
}

/** Publie un événement ; s'il ne peut pas partir par la base, il est livré localement. */
export function publishRealtime<T>(
  channel: RealtimeChannel,
  event: T,
  deliverLocally: (event: T) => void
): void {
  if (!isRealtimeBridgeEnabled()) {
    deliverLocally(event);
    return;
  }
  getSqlClient()
    .notify(channel, JSON.stringify(event))
    .catch((error: unknown) => {
      console.error(`[temps réel] NOTIFY ${channel} impossible`, error);
      deliverLocally(event);
    });
}

/** Démarre (une fois par instance et par canal) l'écoute qui redistribue localement. */
export function ensureRealtimeListener<T>(
  channel: RealtimeChannel,
  deliverLocally: (event: T) => void
): void {
  if (!isRealtimeBridgeEnabled()) {
    return;
  }
  const channels = (globalForBridge.__quantisRealtimeChannels ??= new Set());
  if (channels.has(channel)) {
    return;
  }
  channels.add(channel);

  if (!globalForBridge.__quantisRealtimeListener) {
    globalForBridge.__quantisRealtimeListener = postgres(getRealtimeOptions().listenUrl, {
      max: 1,
      onnotice: () => {},
    });
  }

  globalForBridge.__quantisRealtimeListener
    .listen(channel, (payload) => {
      try {
        deliverLocally(JSON.parse(payload) as T);
      } catch (error) {
        console.error(`[temps réel] message ${channel} illisible`, error);
      }
    })
    .catch((error: unknown) => {
      // Nouvel essai au prochain abonnement
      channels.delete(channel);
      console.error(`[temps réel] LISTEN ${channel} impossible`, error);
    });
}
