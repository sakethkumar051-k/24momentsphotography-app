import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { loadInstallments } from '@/lib/admin-list-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const installments = await loadInstallments();
  return NextResponse.json({ installments });
}