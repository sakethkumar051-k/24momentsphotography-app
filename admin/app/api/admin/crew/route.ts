import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { loadCrew } from '@/lib/admin-list-data';
import { deleteTeamMember, DeleteMemberError } from '@/lib/admin-delete';
import { isSameRequestOrigin } from '@/lib/request-origin';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/validators';

export const dynamic = 'force-dynamic';
const role = z.enum(['team_lead', 'photographer', 'videographer', 'editor']);
const schema = z.object({
  uid: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  name: z.string().trim().min(2).max(150).optional(),
  phone: z.union([z.literal(''), z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/)]).optional(),
  role: role.optional(),
  capabilities: z.array(role).max(4).optional(),
  isActive: z.boolean().optional(),
}).strict().refine(x => Object.keys(x).length > 1, 'Choose a change to save');

export async function GET() {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ members: await loadCrew() });
}

/** Archive keeps assignment, salary and payment references attached to the same uid. */
export async function PATCH(request: NextRequest) {
  const admin = await verifyAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isSameRequestOrigin(request)) return NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const error = field === 'phone' ? 'Enter a valid phone number' : field === 'name' ? 'Enter a name of at least 2 characters' : 'Check the team member details and try again';
    return NextResponse.json({ error }, { status: 400 });
  }
  const { uid, ...changes } = parsed.data;
  // Store Indian mobiles in the same 10-digit form the add-member flow uses.
  if (changes.phone && isValidIndianMobile(changes.phone)) changes.phone = normalizeIndianMobile(changes.phone);
  try {
    await adminDb.runTransaction(async tx => {
      const ref = adminDb.collection('users').doc(uid);
      const snap = await tx.get(ref);
      const prior = snap.data();
      if (!snap.exists || !role.safeParse(prior?.role).success) throw new Error('Crew member not found');
      const capabilities = new Set<string>((changes.capabilities ?? prior?.capabilities ?? []).filter((r: string) => role.safeParse(r).success));
      // Promotion preserves shooting/editing eligibility without granting admin access.
      if (changes.role === 'team_lead' && prior?.role !== 'team_lead') capabilities.add(prior!.role);
      tx.update(ref, { ...changes, capabilities: Array.from(capabilities), updatedAt: FieldValue.serverTimestamp(), updatedBy: admin.uid });
    });
    return NextResponse.json({ success: true });
  } catch (e) {
    if (e instanceof Error && e.message === 'Crew member not found') return NextResponse.json({ error: e.message }, { status: 404 });
    console.error('crew update failed', e);
    return NextResponse.json({ error: 'Could not update crew member. Try again.' }, { status: 500 });
  }
}

/** Permanently removes sign-in and profile; past job/payment records keep the uid. */
export async function DELETE(request: NextRequest) {
  const admin = await verifyAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isSameRequestOrigin(request)) return NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 });
  const parsed = z.object({ uid: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid team member.' }, { status: 400 });
  try {
    await deleteTeamMember(parsed.data.uid, admin.uid);
    return NextResponse.json({ success: true });
  } catch (e) {
    if (e instanceof DeleteMemberError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error('crew delete failed', e);
    return NextResponse.json({ error: 'Could not delete team member. Try again.' }, { status: 500 });
  }
}
