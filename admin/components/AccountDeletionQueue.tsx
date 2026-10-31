'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminGet, adminSend } from '@/lib/admin-fetch';

export default function AccountDeletionQueue() {
  const cache = useQueryClient();
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState('');
  const { data, isError, refetch } = useQuery({
    queryKey: ['account-deletions'],
    queryFn: async () => {
      const response = await adminGet('/api/admin/account-deletions');
      if (!response.ok) throw new Error('Could not load account deletion requests');
      return (await response.json()).requests as { uid: string; requestedAt: string | null }[];
    },
    refetchInterval: 60000,
  });
  async function finish(uid: string) {
    setWorking(uid); setError('');
    try {
      const response = await adminSend('/api/admin/account-deletions', { method: 'POST', json: { uid } });
      if (!response.ok) throw new Error((await response.json()).error || 'Could not complete cleanup');
      await cache.invalidateQueries({ queryKey: ['account-deletions'] });
      await cache.invalidateQueries({ queryKey: ['customers'] });
    } catch (err) { setError(err instanceof Error ? err.message : 'Please retry'); }
    finally { setWorking(null); }
  }
  if (isError) return <div role="alert" className="rounded-xl border border-amber-500/30 p-4 text-sm">Could not check account deletion requests. <button className="text-gold underline" onClick={() => { void refetch(); }}>Retry</button></div>;
  if (!data?.length) return null;
  return <section className="rounded-xl border border-amber-500/30 p-5 space-y-3">
    <h2 className="font-semibold text-[#F5F2EA]">Account deletions needing cleanup</h2>
    <p className="text-sm text-gray-400">These customers confirmed deletion. Retry interrupted account, personal-data or media cleanup. Media cleanup stays queued while photo storage is unavailable.</p>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {data.map(request => <div className="flex flex-wrap items-center justify-between gap-3 text-sm" key={request.uid}>
      <span className="text-gray-300">Request {request.uid.slice(0, 8)}{request.requestedAt ? ` · ${new Date(request.requestedAt).toLocaleDateString('en-IN')}` : ''}</span>
      <button className="btn-ghost" disabled={working !== null} onClick={() => { void finish(request.uid); }}>{working === request.uid ? 'Finishing…' : 'Finish deletion'}</button>
    </div>)}
  </section>;
}
