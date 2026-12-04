import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyPublicOrderTrackingAccess } from '@/db/repositories/orders';
import { AppError, handleApiError } from '@/lib/errors';
import { subscribeDeliveryEventsForOrder } from '@/lib/realtime/delivery-bus';
import { subscribeKitchenEvents } from '@/lib/realtime/kitchen-bus';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
// Flux temps réel : Vercel coupe la fonction à cette limite, le client se reconnecte.
export const maxDuration = 300;

const paramsSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  orderId: z.string().uuid('Identifiant de commande invalide.'),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string; orderId: string }> }
): Promise<Response> {
  try {
    const { slug, orderId } = paramsSchema.parse(await context.params);
    const token = request.nextUrl.searchParams.get('token')?.trim() ?? '';

    if (!token) {
      throw new AppError(404, 'NOT_FOUND', 'Commande introuvable.');
    }

    const access = await verifyPublicOrderTrackingAccess(slug, orderId, token);
    if (!access) {
      throw new AppError(404, 'NOT_FOUND', 'Commande introuvable.');
    }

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
            orderId: access.orderId,
            connectedAt: new Date().toISOString(),
          })}\n\n`
        );

        const unsubscribeDelivery = subscribeDeliveryEventsForOrder(
          access.orderId,
          (event) => {
            safeEnqueue(`event: delivery\ndata: ${JSON.stringify(event)}\n\n`);
          }
        );

        const unsubscribeKitchen = subscribeKitchenEvents(
          access.establishmentId,
          (event) => {
            if (event.orderId === access.orderId) {
              safeEnqueue(`event: order\ndata: ${JSON.stringify(event)}\n\n`);
            }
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
          unsubscribeDelivery();
          unsubscribeKitchen();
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

