import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { loadStoragePage, saveStorageRecord } from '@/lib/admin-list-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const data = await loadStoragePage();
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = await saveStorageRecord(body, { adminUid: admin.uid });
  return NextResponse.json({ success: true, id });
}

export async function PATCH(request: Request) {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) {
    return NextResponse.json({ error: 'id is required' }, { status: 400 });
  }
  await saveStorageRecord(body, { id, adminUid: admin.uid });
  return NextResponse.json({ success: true, id });
}