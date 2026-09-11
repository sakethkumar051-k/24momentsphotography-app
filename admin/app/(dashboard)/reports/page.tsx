import { loadFinanceSnapshot } from '@/lib/admin-finance-data';
import ReportsClient, { type Snapshot } from './ReportsClient';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const snapshot = (await loadFinanceSnapshot()) as unknown as Snapshot;
  return <ReportsClient initialSnapshot={snapshot} />;
}