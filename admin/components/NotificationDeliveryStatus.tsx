'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminGet, adminSend } from '@/lib/admin-fetch';

export default function NotificationDeliveryStatus() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { data, isError, refetch } = useQuery({
    queryKey: ['notification-delivery'],
    queryFn: async () => {
      const response = await adminGet('/api/admin/notification-retries');
      if (!response.ok) throw new Error('Could not check notification delivery');
      return await response.json() as { pending: number; morePossible: boolean };
    },
  });
  async function retry() {
    setBusy(true); setMessage('');
    try {
      const response = await adminSend('/api/admin/notification-retries', { method: 'POST' });
      if (!response.ok) throw new Error('Could not retry delivery. Please try again.');
      const result = await response.json();
      setMessage(`${result.sent} of ${result.attempted} notifications finished delivery.`);
      await refetch();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Please retry'); }
    finally { setBusy(false); }
  }
  if (!isError && !data?.pending && !message) return null;
  return <section className="mt-5 rounded-xl border border-gold/30 p-5 space-y-3">
    <h2 className="font-semibold">Notification delivery</h2>
    <p className="text-sm text-gray-400">{isError ? 'Could not check delivery.' : `${data?.pending ?? 0}${data?.morePossible ? '+' : ''} device notifications need another attempt. Alerts remain available in the app.`}</p>
    {message && <p role="status" className="text-sm">{message}</p>}
    <button className="btn-ghost" type="button" disabled={busy} onClick={() => { if (isError) void refetch(); else void retry(); }}>{busy ? 'Retrying…' : isError ? 'Check again' : 'Retry delivery'}</button>
  </section>;
}
