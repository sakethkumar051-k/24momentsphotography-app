import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { loadDashboardSnapshot } from '@/lib/admin-list-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const snapshot = await loadDashboardSnapshot();
  return NextResponse.json(snapshot);
}