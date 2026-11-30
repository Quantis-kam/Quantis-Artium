import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createEstablishmentApiKey } from '@/db/repositories/platform';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createApiKeySchema } from '@/lib/platform/schemas';
import { serializeApiKey } from '@/lib/platform/serialize';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'api_keys:manage'
    );

    const body: unknown = await request.json();
    const input = createApiKeySchema.parse(body);

    const created = await createEstablishmentApiKey(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json(
      {
        apiKey: serializeApiKey(created.apiKey),
        plainTextKey: created.plainTextKey,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

