'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useDialog } from '@/hooks/useDialog';
import {
  collection,
  getDocs,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { callFn } from '@/lib/call-fn';
import { formatCurrency } from '@/lib/utils';
import { paiseForInput, parseRupeesInput } from '@/lib/payment-math';
import { Banknote, Loader2, X } from 'lucide-react';

export interface InstallmentOption {
  id: string;
  installmentNumber: number;
  amount: number;
  status: string;
}

interface RecordPaymentDialogProps {
  parentType: 'booking' | 'wedding';
  parentId: string;
  advanceOpen: boolean;
  advanceAmountPaise?: number | null;
  balanceOpen?: boolean;
  balanceAmountPaise?: number | null;
  onClose: () => void;
  onRecorded: () => void;
}

type Target = 'advance' | 'balance' | 'installment';

/**
 * Records cash received at the studio or venue. This is the only settlement
 * path — there is no online checkout.
 */
export default function RecordPaymentDialog({
  parentType,
  parentId,
  advanceOpen,
  advanceAmountPaise,
  balanceOpen,
  balanceAmountPaise,
  onClose,
  onRecorded,
}: RecordPaymentDialogProps) {
  const queryClient = useQueryClient();
  const [installments, setInstallments] = useState<InstallmentOption[]>([]);
  const [installmentsStatus, setInstallmentsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const requestRef = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setInstallmentsStatus('loading');
    (async () => {
      try {
        const snap = await getDocs(
          query(
            collection(clientDb, 'installments'),
            where(
              parentType === 'booking' ? 'bookingId' : 'weddingId',
              '==',
              parentId,
            ),
            orderBy('installmentNumber', 'asc'),
          ),
        );
        if (cancelled) return;
        setInstallments(
          snap.docs.map((d) => {
            const raw = d.data() as {
              installmentNumber?: number;
              amount?: number;
              status?: string;
            };
            return {
              id: d.id,
              installmentNumber: raw.installmentNumber ?? 0,
              amount: raw.amount ?? 0,
              status: raw.status ?? 'pending',
            };
          }),
        );
        setInstallmentsStatus('ready');
      } catch (err) {
        console.warn('load installments for payment dialog', err);
        if (!cancelled) setInstallmentsStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [parentType, parentId, loadAttempt]);

  const openInstallments = useMemo(
    () => installments.filter((i) => i.status === 'pending' || i.status === 'requested'),
    [installments],
  );
  const remainingBalancePaise = Math.max(
    0,
    (balanceAmountPaise ?? 0) - installments
      .filter((i) => i.status === 'paid')
      .reduce((sum, i) => sum + i.amount, 0),
  );

  const targets = useMemo(() => {
    const list: { value: Target; label: string; amount: number | null }[] = [];
    if (advanceOpen && (advanceAmountPaise ?? 0) > 0) {
      list.push({
        value: 'advance',
        label: 'Advance / booking amount',
        amount: advanceAmountPaise ?? null,
      });
    }
    if (openInstallments.length > 0) {
      list.push({ value: 'installment', label: 'A part payment', amount: null });
    }
    if (balanceOpen && parentType === 'booking' && remainingBalancePaise > 0 && openInstallments.length === 0) {
      list.push({
        value: 'balance',
        label: 'Final balance / mark paid',
        amount: remainingBalancePaise,
      });
    }
    return list;
  }, [
    advanceOpen,
    advanceAmountPaise,
    balanceOpen,
    remainingBalancePaise,
    openInstallments.length,
    parentType,
  ]);

  const [target, setTarget] = useState<Target | null>(null);
  const [installmentId, setInstallmentId] = useState<string>('');
  const [rupees, setRupees] = useState('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<'cash' | 'upi'>('cash');
  const [receivedOn, setReceivedOn] = useState(
    () => new Date().toLocaleDateString('en-CA'),
  );
  const [saving, setSaving] = useState(false);
  const dialog = useDialog(() => { if (!saving) onClose(); });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (installmentsStatus !== 'ready') return;
    if (targets.length === 0) return;
    if (!target || !targets.some((t) => t.value === target)) {
      setTarget(targets[0].value);
      if (targets[0].value === 'advance') setRupees(paiseForInput(advanceAmountPaise));
      if (targets[0].value === 'balance') setRupees(paiseForInput(remainingBalancePaise));
      if (targets[0].value === 'installment') {
        setRupees(paiseForInput(openInstallments[0]?.amount));
      }
    }
  }, [targets, target, installmentsStatus, advanceAmountPaise, remainingBalancePaise, openInstallments]);

  useEffect(() => {
    if (openInstallments.length === 0) {
      if (installmentId) setInstallmentId('');
      return;
    }
    if (!openInstallments.some((i) => i.id === installmentId)) {
      setInstallmentId(openInstallments[0].id);
      if (target === 'installment') {
        setRupees(paiseForInput(openInstallments[0].amount));
      }
    }
  }, [openInstallments, installmentId, target]);

  const selectedInstallment = openInstallments.find(
    (i) => i.id === installmentId,
  );
  const amountPaise = parseRupeesInput(rupees);

  function pickTarget(next: Target) {
    setTarget(next);
    setError(null);
    if (next === 'advance' && advanceAmountPaise) {
      setRupees(paiseForInput(advanceAmountPaise));
    } else if (next === 'balance' && remainingBalancePaise) {
      setRupees(paiseForInput(remainingBalancePaise));
    } else if (next === 'installment' && selectedInstallment) {
      setRupees(paiseForInput(selectedInstallment.amount));
    }
  }

  function pickInstallment(id: string) {
    setInstallmentId(id);
    const inst = openInstallments.find((i) => i.id === id);
    if (inst) setRupees(paiseForInput(inst.amount));
  }

  async function handleSave() {
    if (installmentsStatus !== 'ready') {
      setError('Part payments are not available yet. Retry loading before recording cash.');
      return;
    }
    if (!target) {
      setError('Nothing is due on this record right now.');
      return;
    }
    if (amountPaise === null) {
      setError('Enter a positive amount with at most two decimal places.');
      return;
    }
    if (target === 'installment' && !installmentId) {
      setError('Choose which part payment this settles.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const receivedAt = new Date(`${receivedOn}T12:00:00`).toISOString();
      const signature = JSON.stringify({ parentType, parentId, target, installmentId, amountPaise, note, receivedAt, method });
      if (requestRef.current?.signature !== signature) {
        requestRef.current = { signature, key: crypto.randomUUID() };
      }
      await callFn('recordOfflinePayment', {
        parentType,
        parentId,
        target,
        installmentId: target === 'installment' ? installmentId : undefined,
        amount: amountPaise,
        idempotencyKey: requestRef.current.key,
        method,
        note,
        receivedAt,
      });
      // Part-payment lists (bookings) are cached queries, not live listeners:
      // refresh them so a paid installment stops showing "Awaiting".
      void queryClient.invalidateQueries({ queryKey: ['admin-installments'] });
      onRecorded();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Record payment received" className="panel w-full max-w-[520px] max-h-[90dvh] overflow-y-auto">
        <div className="panel-header sticky top-0 bg-[#121214] z-10">
          <div>
            <div className="panel-title flex items-center gap-[7px]">
              <Banknote className="w-[14px] h-[14px] text-gold" />
              Record payment received
            </div>
            <div className="panel-sub">
              Record money after it reaches you — cash in hand or a UPI transfer
              you can see in your bank app. Recording the advance unlocks the
              customer&apos;s dashboard.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="text-[#A1A1AC] hover:text-[#F5F2EA] p-1"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-[18px] space-y-[16px]">
          {installmentsStatus === 'loading' ? (
            <p className="text-[12.5px] text-[#A1A1AC]">Loading part payments…</p>
          ) : installmentsStatus === 'error' ? (
            <div role="alert" className="space-y-3 text-[12.5px] text-error">
              <p>Could not load part payments. No payment has been recorded.</p>
              <button type="button" className="btn-subtle px-3 py-2" onClick={() => setLoadAttempt((n) => n + 1)}>Retry loading</button>
            </div>
          ) : targets.length === 0 ? (
            <p className="text-[12.5px] text-[#A1A1AC]">
              No payment is due yet. Set an advance or part payment first,
              or download a receipt from the Payments tab if this record is paid.
            </p>
          ) : (
            <>
              <div>
                <span className="eyebrow block mb-[7px]">How was it paid?</span>
                <div className="flex gap-[6px]" role="radiogroup" aria-label="Payment method">
                  {(['cash', 'upi'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={method === value}
                      onClick={() => setMethod(value)}
                      className={`flex-1 px-[12px] py-[10px] rounded-lg border text-[12.5px] transition-colors ${
                        method === value
                          ? 'border-gold/40 bg-gold/[0.08] text-[#F5F2EA]'
                          : 'border-white/[0.06] bg-white/[0.02] text-[#A1A1AC] hover:text-[#F5F2EA]'
                      }`}
                    >
                      {value === 'cash' ? 'Cash' : 'UPI transfer'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="eyebrow block mb-[7px]">
                  What is this payment for?
                </label>
                <div className="flex flex-col gap-[6px]">
                  {targets.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => pickTarget(t.value)}
                      className={`flex items-center justify-between px-[12px] py-[10px] rounded-lg border text-[12.5px] text-left transition-colors ${
                        target === t.value
                          ? 'border-gold/40 bg-gold/[0.08] text-[#F5F2EA]'
                          : 'border-white/[0.06] bg-white/[0.02] text-[#A1A1AC] hover:text-[#F5F2EA]'
                      }`}
                    >
                      <span>{t.label}</span>
                      {t.amount ? (
                        <span className="tabular-nums text-[11.5px]">
                          {formatCurrency(t.amount)} due
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>

              {target === 'installment' && (
                <div>
                  <label className="eyebrow block mb-[6px]">
                    Which part payment?
                  </label>
                  <select
                    value={installmentId}
                    onChange={(e) => pickInstallment(e.target.value)}
                    className="input-field w-full"
                  >
                    {openInstallments.map((i) => (
                      <option key={i.id} value={i.id}>
                        Part {i.installmentNumber} — {formatCurrency(i.amount)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-[12px]">
                <div>
                  <label className="eyebrow block mb-[6px]">
                    {method === 'upi' ? 'UPI amount received (₹)' : 'Cash received (₹)'}
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={rupees}
                    onChange={(e) => setRupees(e.target.value)}
                    placeholder="50000"
                    className="input-field w-full tabular-nums"
                  />
                </div>
                <div>
                  <label className="eyebrow block mb-[6px]">
                    Date received
                  </label>
                  <input
                    type="date"
                    value={receivedOn}
                    max={new Date().toLocaleDateString('en-CA')}
                    onChange={(e) => setReceivedOn(e.target.value)}
                    className="input-field w-full"
                  />
                </div>
              </div>

              <div>
                <label className="eyebrow block mb-[6px]">
                  Note for your records (optional)
                </label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="e.g. Collected at the venue from the bride's father"
                  className="input-field w-full resize-none"
                />
              </div>

              {error && (
                <p className="text-[12px] text-error">{error}</p>
              )}

              <div className="flex items-center gap-[8px] pt-[4px]">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="btn-primary flex-1 h-[38px] text-[12.5px] inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {saving && (
                    <Loader2 className="w-[13px] h-[13px] animate-spin" />
                  )}
                  {amountPaise !== null
                    ? `Record ${formatCurrency(amountPaise)} ${method === 'upi' ? 'UPI payment' : 'cash'}`
                    : 'Record payment'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-subtle h-[38px] px-[16px] text-[12.5px]"
                >
                  Cancel
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
