import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { loadFinanceSnapshot } from '@/lib/admin-finance-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const snapshot = await loadFinanceSnapshot();
  return NextResponse.json(snapshot);
}