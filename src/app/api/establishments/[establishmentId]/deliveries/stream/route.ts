import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { subscribeDeliveryEventsForEstablishment } from '@/lib/realtime/delivery-bus';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// Flux temps réel : Vercel coupe la fonction à cette limite, le client se reconnecte.
export const maxDuration = 300;

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<Response> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:read'
    );

    const encoder = new TextEncoder();
    let cleanup = () => {};

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;

        const safeEnqueue = (chunk: string) => {
          if (closed) {
            return;
          }
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            closed = true;
          }
        };

        safeEnqueue(
          `event: ready\ndata: ${JSON.stringify({
            establishmentId,
            connectedAt: new Date().toISOString(),
          })}\n\n`
        );

        const unsubscribe = subscribeDeliveryEventsForEstablishment(
          establishmentId,
          (event) => {
            safeEnqueue(`event: delivery\ndata: ${JSON.stringify(event)}\n\n`);
          }
        );

        const heartbeatTimer = setInterval(() => {
          safeEnqueue(`: keepalive ${Date.now()}\n\n`);
        }, 20_000);

        const tearDown = () => {
          if (closed) {
            return;
          }
          closed = true;
          clearInterval(heartbeatTimer);
          unsubscribe();
          try {
            controller.close();
          } catch {
            // Flux déjà fermé
          }
        };

        cleanup = tearDown;
        request.signal.addEventListener('abort', tearDown, { once: true });
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

