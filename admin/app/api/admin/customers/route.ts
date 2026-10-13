import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { loadCustomers, loadCustomerBookings } from '@/lib/customer-data';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const customerId = new URL(request.url).searchParams.get('customerId');
  if (customerId !== null) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(customerId)) {
      return NextResponse.json({ error: 'Invalid customer ID' }, { status: 400 });
    }
    return NextResponse.json({ bookings: await loadCustomerBookings(customerId) });
  }
  return NextResponse.json({ customers: await loadCustomers() });
}
