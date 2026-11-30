import { NextResponse, type NextRequest } from 'next/server';
import { createAdditionalEstablishmentForOwner } from '@/db/repositories/auth';
import { createEstablishmentSchema } from '@/lib/auth/schemas';
import { requireServerSession } from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

export async function GET(): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    return NextResponse.json(
      {
        establishments: session.memberships.map((m) => ({
          id: m.establishmentId,
          slug: m.establishmentSlug,
          name: m.establishmentName,
          type: m.establishmentType,
          plan: m.establishmentPlan,
          status: m.establishmentStatus,
          city: m.city,
          country: m.country,
          role: m.role,
        })),
      },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const body: unknown = await request.json();
    const input = createEstablishmentSchema.parse(body);

    const created = await createAdditionalEstablishmentForOwner(
      session.user.id,
      session.sessionId,
      input
    );

    return NextResponse.json(
      {
        establishment: {
          id: created.establishment.id,
          slug: created.establishment.slug,
          name: created.establishment.name,
          type: created.establishment.type,
          plan: created.establishment.plan,
          status: created.establishment.status,
          city: created.establishment.city,
          country: created.establishment.country,
        },
        membershipId: created.membershipId,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

