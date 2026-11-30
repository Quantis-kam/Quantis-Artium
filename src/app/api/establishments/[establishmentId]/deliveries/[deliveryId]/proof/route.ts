import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  completeDeliveryWithProof,
  getDeliveryProofPhotoKey,
} from '@/db/repositories/delivery';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { buildProofPhotoResponse } from '@/lib/delivery/proof-response';
import { completeDeliveryProofFieldsSchema } from '@/lib/delivery/schemas';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  deliveryId: z.string().uuid('Identifiant de course invalide.'),
});

export async function GET(
  _request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; deliveryId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, deliveryId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:read'
    );

    const key = await getDeliveryProofPhotoKey(establishmentId, deliveryId);
    return await buildProofPhotoResponse(key);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; deliveryId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, deliveryId } = paramsSchema.parse(
      await context.params
    );
    const membership = assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'delivery:courier'
    );

    const contentType = request.headers.get('content-type') ?? '';
    let fieldsRaw: unknown;
    let photoBuffer: Buffer | undefined;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      fieldsRaw = {
        otpCode: formData.get('otpCode') ?? undefined,
        recipientName: formData.get('recipientName') ?? undefined,
        notes: formData.get('notes') ?? undefined,
      };
      const fileEntry = formData.get('photo');
      if (fileEntry instanceof File && fileEntry.size > 0) {
        const arrBuf = await fileEntry.arrayBuffer();
        photoBuffer = Buffer.from(arrBuf);
      }
    } else {
      fieldsRaw = await parseJsonBody(request);
    }

    const fields = completeDeliveryProofFieldsSchema.parse(fieldsRaw);
    const delivery = await completeDeliveryWithProof(
      establishmentId,
      session.user.id,
      membership.role,
      deliveryId,
      fields,
      photoBuffer
    );

    return NextResponse.json({ delivery }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

