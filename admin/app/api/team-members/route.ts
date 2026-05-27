import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth';

const ALLOWED_ROLES = [
  'team_lead',
  'photographer',
  'videographer',
  'editor',
] as const;

const inputSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+?\d{1,3}[\s-]?)?\d{7,14}$/, 'Invalid phone number'),
  password: z.string().min(8).max(128),
  role: z.enum(ALLOWED_ROLES),
});

export async function POST(request: NextRequest) {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let input: z.infer<typeof inputSchema>;
  try {
    input = inputSchema.parse(await request.json());
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? err.issues[0]?.message ?? 'Invalid input'
        : 'Invalid input';
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const userRecord = await adminAuth.createUser({
      email: input.email,
      password: input.password,
      displayName: input.name,
      phoneNumber: input.phone.startsWith('+') ? input.phone : undefined,
    });

    await adminAuth.setCustomUserClaims(userRecord.uid, { role: input.role });

    await adminDb.collection('users').doc(userRecord.uid).set({
      uid: userRecord.uid,
      role: input.role,
      name: input.name,
      email: input.email,
      phone: input.phone,
      fcmToken: null,
      isActive: true,
      profilePhotoUrl: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, uid: userRecord.uid });
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code: string }).code)
        : '';
    if (code === 'auth/email-already-exists') {
      return NextResponse.json(
        { error: 'Email already in use' },
        { status: 409 },
      );
    }
    if (code === 'auth/invalid-phone-number') {
      return NextResponse.json(
        { error: 'Invalid phone number' },
        { status: 400 },
      );
    }
    console.error('team-members create error', err);
    return NextResponse.json(
      { error: 'Failed to create team member' },
      { status: 500 },
    );
  }
}
