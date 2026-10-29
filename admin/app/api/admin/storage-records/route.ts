import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { loadStoragePage } from '@/lib/admin-list-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const data = await loadStoragePage();
  return NextResponse.json(data);
}

// All writers now use the transactional disk register. Retain legacy reads for
// older administrative clients, but never permit this route to bypass capacity.
export async function POST() {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ error: 'Use the disk register to edit storage records. Refresh this page and retry.' }, { status: 410 });
}

export const PATCH = POST;
