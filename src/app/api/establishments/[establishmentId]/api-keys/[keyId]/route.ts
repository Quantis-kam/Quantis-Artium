import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { revokeEstablishmentApiKey } from '@/db/repositories/platform';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { serializeApiKey } from '@/lib/platform/serialize';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  keyId: z.string().uuid('Identifiant de clé API invalide.'),
});

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; keyId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, keyId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'api_keys:manage'
    );

    const revoked = await revokeEstablishmentApiKey(
      establishmentId,
      session.user.id,
      keyId
    );

    return NextResponse.json(
      { apiKey: serializeApiKey(revoked) },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

