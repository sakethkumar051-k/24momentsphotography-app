'use client';

import { useEffect, useMemo, useState } from 'react';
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
  const [installments, setInstallments] = useState<InstallmentOption[]>([]);

  useEffect(() => {
    let cancelled = false;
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
      } catch (err) {
        console.warn('load installments for payment dialog', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [parentType, parentId]);

  const openInstallments = useMemo(
    () => installments.filter((i) => i.status !== 'paid'),
    [installments],
  );

  const targets = useMemo(() => {
    const list: { value: Target; label: string; amount: number | null }[] = [];
    if (advanceOpen) {
      list.push({
        value: 'advance',
        label: 'Advance / booking amount',
        amount: advanceAmountPaise ?? null,
      });
    }
    if (openInstallments.length > 0) {
      list.push({ value: 'installment', label: 'A part payment', amount: null });
    }
    if (balanceOpen && parentType === 'booking') {
      list.push({
        value: 'balance',
        label: 'Final balance / mark paid',
        amount: balanceAmountPaise ?? null,
      });
    }
    // Always leave a way to record cash — testers were blocked when no
    // quotation/advance had been set yet.
    if (list.length === 0) {
      if (parentType === 'booking') {
        list.push({
          value: 'balance',
          label: 'Cash received — mark booking paid',
          amount: balanceAmountPaise ?? null,
        });
      } else {
        list.push({
          value: 'advance',
          label: 'Cash received — mark advance paid',
          amount: advanceAmountPaise ?? null,
        });
      }
    }
    return list;
  }, [
    advanceOpen,
    advanceAmountPaise,
    balanceOpen,
    balanceAmountPaise,
    openInstallments.length,
    parentType,
  ]);

  const [target, setTarget] = useState<Target | null>(
    targets[0]?.value ?? null,
  );
  const [installmentId, setInstallmentId] = useState<string>('');
  const [rupees, setRupees] = useState<string>(() => {
    const first = targets[0]?.amount;
    return first ? String(Math.round(first / 100)) : '';
  });
  const [note, setNote] = useState('');
  const [receivedOn, setReceivedOn] = useState(
    () => new Date().toISOString().slice(0, 10),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (targets.length === 0) return;
    if (!target || !targets.some((t) => t.value === target)) {
      setTarget(targets[0].value);
    }
  }, [targets, target]);

  useEffect(() => {
    if (openInstallments.length === 0) {
      if (installmentId) setInstallmentId('');
      return;
    }
    if (!openInstallments.some((i) => i.id === installmentId)) {
      setInstallmentId(openInstallments[0].id);
    }
  }, [openInstallments, installmentId]);

  const selectedInstallment = openInstallments.find(
    (i) => i.id === installmentId,
  );
  const amountPaise = Math.round((Number(rupees) || 0) * 100);

  function pickTarget(next: Target) {
    setTarget(next);
    setError(null);
    if (next === 'advance' && advanceAmountPaise) {
      setRupees(String(Math.round(advanceAmountPaise / 100)));
    } else if (next === 'balance' && balanceAmountPaise) {
      setRupees(String(Math.round(balanceAmountPaise / 100)));
    } else if (next === 'installment' && selectedInstallment) {
      setRupees(String(Math.round(selectedInstallment.amount / 100)));
    }
  }

  function pickInstallment(id: string) {
    setInstallmentId(id);
    const inst = openInstallments.find((i) => i.id === id);
    if (inst) setRupees(String(Math.round(inst.amount / 100)));
  }

  async function handleSave() {
    if (!target) {
      setError('Nothing is due on this record right now.');
      return;
    }
    if (amountPaise <= 0) {
      setError('Enter how much cash you received.');
      return;
    }
    if (target === 'installment' && !installmentId) {
      setError('Choose which part payment this settles.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await callFn('recordOfflinePayment', {
        parentType,
        parentId,
        target,
        installmentId: target === 'installment' ? installmentId : undefined,
        amount: amountPaise,
        method: 'cash',
        note,
        receivedAt: new Date(`${receivedOn}T12:00:00`).toISOString(),
      });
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
      <div className="panel w-full max-w-[520px] max-h-[90vh] overflow-y-auto">
        <div className="panel-header sticky top-0 bg-[#121214] z-10">
          <div>
            <div className="panel-title flex items-center gap-[7px]">
              <Banknote className="w-[14px] h-[14px] text-gold" />
              Record cash received
            </div>
            <div className="panel-sub">
              Mark cash collected at the studio or venue. This unlocks the
              customer&apos;s dashboard once the advance is recorded.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8A8A95] hover:text-white p-1"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-[18px] space-y-[16px]">
          {targets.length === 0 ? (
            <p className="text-[12.5px] text-[#8A8A95]">
              This record is already marked paid. You can still download a
              receipt from the Payments tab.
            </p>
          ) : (
            <>
              <div>
                <label className="eyebrow block mb-[7px]">
                  What is this cash for?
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
                          : 'border-white/[0.06] bg-white/[0.02] text-[#8A8A95] hover:text-white'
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
                    Cash received (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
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
                    max={new Date().toISOString().slice(0, 10)}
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
                  {amountPaise > 0
                    ? `Record ${formatCurrency(amountPaise)} cash`
                    : 'Record cash'}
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
