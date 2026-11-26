'use client';

import { useState, useMemo } from 'react';
import { useDialog } from '@/hooks/useDialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { callFn } from '@/lib/call-fn';
import { adminGet } from '@/lib/admin-fetch';
import { reviveTimestamps } from '@/lib/revive-timestamps';
import type { InstallmentDocument } from '@/types';
import {
  Loader2,
  Plus,
  Send,
  CheckCircle2,
  Clock,
  IndianRupee,
  X,
} from 'lucide-react';
import {
  cn,
  formatDate,
  rupeesToPaise,
  paiseToRupees,
} from '@/lib/utils';

const formatRupees = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    // Show paise as two digits (₹42,500.50), never one (₹42,500.5).
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);

interface Props {
  bookingId: string;
  totalPaise: number;
  advancePaidPaise: number;
  onToast: (msg: string, type: 'success' | 'error') => void;
}

export function BookingInstallmentsPanel({
  bookingId,
  totalPaise,
  advancePaidPaise,
  onToast,
}: Props) {
  const queryClient = useQueryClient();
  const { data: installments = [], isLoading: loading, isError, refetch } = useQuery({
    queryKey: ['admin-installments'],
    queryFn: async () => {
      const res = await adminGet('/api/admin/installments');
      if (!res.ok) throw new Error('Could not load installments');
      const json = (await res.json()) as { installments?: InstallmentDocument[] };
      return reviveTimestamps(json.installments ?? []) as InstallmentDocument[];
    },
    select: (rows) => rows.filter((i) => i.bookingId === bookingId),
  });
  const [showForm, setShowForm] = useState(false);

  const summary = useMemo(() => {
    const paid = installments
      .filter((i) => i.status === 'paid')
      .reduce((s, i) => s + i.amount, 0);
    const pending = installments
      .filter((i) => i.status === 'requested' || i.status === 'pending')
      .reduce((s, i) => s + i.amount, 0);
    const balance = totalPaise - advancePaidPaise - paid - pending;
    return { paid, pending, balance };
  }, [installments, totalPaise, advancePaidPaise]);

  const nextNumber =
    Math.max(0, ...installments.map((i) => i.installmentNumber ?? 0)) + 1;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500 uppercase tracking-wider">
          Installments
        </p>
        <button
          onClick={() => setShowForm(true)}
          disabled={loading || isError || summary.balance <= 0}
          className="text-xs text-gold hover:text-gold-light flex items-center gap-1 disabled:opacity-40"
          title={
            summary.balance <= 0
              ? 'No balance remaining to schedule'
              : undefined
          }
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <SummaryPill label="Paid" value={summary.paid} tone="emerald" />
        <SummaryPill label="Pending" value={summary.pending} tone="amber" />
        <SummaryPill label="Balance" value={summary.balance} tone="gold" />
      </div>

      {isError ? <div role="alert" className="text-sm text-red-300">Could not load installments. <button type="button" className="underline" onClick={() => { void refetch(); }}>Try again</button></div> : loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : installments.length === 0 ? (
        <p className="text-sm text-gray-500 italic">
          No installments yet — schedule one with{' '}
          <span className="text-gold">+ Add</span>.
        </p>
      ) : (
        <div className="space-y-2">
          {installments.map((i) => (
            <div
              key={i.id}
              className="flex items-center gap-3 bg-[#0F0F17] rounded-lg border border-[#2A2A3A]/60 px-3 py-2"
            >
              <span className="px-2 py-0.5 rounded text-[11px] bg-gold/15 text-gold">
                #{i.installmentNumber}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-[#F5F2EA] tabular-nums">
                  {formatRupees(i.amount)}
                </p>
                <p className="text-[11px] text-gray-500">
                  {i.dueDate ? `Due ${formatDate(i.dueDate)}` : 'No due date'}
                </p>
              </div>
              {i.status === 'paid' ? (
                <span className="flex items-center gap-1 text-xs text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Paid
                </span>
              ) : i.status === 'requested' ? (
                <span className="flex items-center gap-1 text-xs text-amber-400">
                  <Clock className="w-3.5 h-3.5" />
                  Awaiting
                </span>
              ) : (
                <span className="text-xs text-gray-400 capitalize">
                  {i.status}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <NewInstallmentModal
          bookingId={bookingId}
          installmentNumber={nextNumber}
          maxPaise={summary.balance}
          onClose={() => setShowForm(false)}
          onSaved={() => {
            onToast('Installment scheduled', 'success');
            setShowForm(false);
            void queryClient.invalidateQueries({ queryKey: ['admin-installments'] });
          }}
          onError={(m) => onToast(m, 'error')}
        />
      )}
    </div>
  );
}

function SummaryPill({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'emerald' | 'amber' | 'gold';
}) {
  const colorClass =
    tone === 'emerald'
      ? 'text-emerald-400'
      : tone === 'amber'
        ? 'text-amber-400'
        : 'text-gold';
  return (
    <div className="bg-[#0F0F17] rounded-lg border border-[#2A2A3A]/60 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wider text-gray-500">
        {label}
      </p>
      <p className={cn('text-sm tabular-nums', colorClass)}>
        {formatRupees(Math.max(0, value))}
      </p>
    </div>
  );
}

function NewInstallmentModal({
  bookingId,
  installmentNumber,
  maxPaise,
  onClose,
  onSaved,
  onError,
}: {
  bookingId: string;
  installmentNumber: number;
  maxPaise: number;
  onClose: () => void;
  onSaved: () => void;
  onError: (m: string) => void;
}) {
  const [rupees, setRupees] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const dialog = useDialog(() => { if (!saving) onClose(); });

  const valuePaise = (() => {
    const r = parseFloat(rupees);
    if (isNaN(r)) return 0;
    return rupeesToPaise(r);
  })();
  const canSave =
    !saving && valuePaise > 0 && valuePaise <= maxPaise;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        bookingId,
        amount: valuePaise,
        installmentNumber,
      };
      if (dueDate) payload.dueDate = new Date(dueDate).toISOString();
      await callFn('createBookingInstallment', payload);
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      onError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-50 animate-fade-in"
        onClick={onClose}
      />
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Schedule installment ${installmentNumber}`} className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-[calc(100%-24px)] max-h-[90dvh] overflow-y-auto max-w-sm bg-[#121214] border border-[#2A2A3A] rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#2A2A3A]">
          <h3 className="text-sm font-semibold text-[#F5F2EA]">
            Schedule installment #{installmentNumber}
          </h3>
          <button
            onClick={onClose}
            aria-label="Close installment editor" disabled={saving}
            className="p-1.5 rounded hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Amount (₹)
            </label>
            <div className="relative">
              <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
              <input
                type="number"
                min={0}
                value={rupees}
                onChange={(e) => setRupees(e.target.value)}
                placeholder={`Max ${paiseToRupees(maxPaise).toLocaleString('en-IN')}`}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg pl-9 pr-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50 tabular-nums"
              />
            </div>
            {valuePaise > maxPaise && (
              <p className="text-[11px] text-red-400 mt-1">
                Exceeds remaining balance ({formatRupees(maxPaise)})
              </p>
            )}
          </div>
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Due date (optional)
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-[#2A2A3A]">
          <button onClick={onClose} className="btn-ghost py-2 px-4 text-sm">
            Cancel
          </button>
          <button
            onClick={save}
            disabled={!canSave}
            className="btn-gold py-2 px-4 text-sm flex items-center gap-2 disabled:opacity-40"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Scheduling…
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Schedule
              </>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
