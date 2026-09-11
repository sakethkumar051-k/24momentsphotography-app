import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { loadCrew, setCrewActive } from '@/lib/admin-list-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const members = await loadCrew();
  return NextResponse.json({ members });
}

export async function PATCH(request: Request) {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    uid?: string;
    isActive?: boolean;
  };
  if (!body.uid || typeof body.isActive !== 'boolean') {
    return NextResponse.json({ error: 'uid and isActive are required' }, { status: 400 });
  }
  const user = await adminDb.collection('users').doc(body.uid).get();
  const role = user.data()?.role;
  if (
    !user.exists ||
    !['team_lead', 'photographer', 'videographer', 'editor'].includes(
      String(role),
    )
  ) {
    return NextResponse.json({ error: 'Crew member not found' }, { status: 404 });
  }
  await setCrewActive(body.uid, body.isActive);
  return NextResponse.json({ success: true });
}