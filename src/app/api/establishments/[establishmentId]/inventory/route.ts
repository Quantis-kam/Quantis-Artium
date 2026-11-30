import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createInventoryItem,
  listEstablishmentInventory,
} from '@/db/repositories/operations';
import { parseJsonBody } from '@/lib/auth/http';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';
import { createInventoryItemSchema } from '@/lib/operations/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId } = paramsSchema.parse(await context.params);
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'inventory:read'
    );

    const data = await listEstablishmentInventory(establishmentId);
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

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
      'inventory:manage'
    );

    const rawBody = await parseJsonBody(request);
    const input = createInventoryItemSchema.parse(rawBody);
    const item = await createInventoryItem(
      establishmentId,
      session.user.id,
      input
    );

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

