import { redirect } from 'next/navigation';
import { verifyAdmin } from '@/lib/auth';
import DashboardShell from './DashboardShell';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await verifyAdmin();
  if (!admin) redirect('/login');

  return <DashboardShell adminEmail={admin.email}>{children}</DashboardShell>;
}
