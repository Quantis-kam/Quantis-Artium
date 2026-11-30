import { NextResponse } from 'next/server';
import { getClientConciergeOverview } from '@/db/repositories/client-concierge';
import { requireServerSession } from '@/lib/auth/session';
import { handleApiError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const overview = await getClientConciergeOverview(session.user.id);
    return NextResponse.json({ overview }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

