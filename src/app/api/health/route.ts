import { NextResponse } from 'next/server';
import { getFoundationSnapshot } from '@/db/repositories/foundation';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const snapshot = await getFoundationSnapshot();

  return NextResponse.json(
    {
      status: snapshot.dbHealthy ? 'ok' : 'degraded',
      database: snapshot.dbHealthy ? 'connected' : 'unavailable',
      rlsEnforcedTables: snapshot.rlsEnforcedTablesCount,
      unscopedAccessibleTours: snapshot.unscopedAccessibleToursCount,
      publicEstablishments: snapshot.publicEstablishments.length,
      publishedTours: snapshot.publishedToursCount,
    },
    { status: snapshot.dbHealthy ? 200 : 503 }
  );
}

