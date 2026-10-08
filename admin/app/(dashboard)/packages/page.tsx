'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { callFn } from '@/lib/call-fn';
import { formatCurrency } from '@/lib/utils';
import AdminTopbar from '@/components/ui/AdminTopbar';
import LoadError from '@/components/studio/LoadError';
import { Panel, PanelHeader } from '@/components/ui/AdminPanel';
import {
  Archive,
  Check,
  Loader2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';

interface LineItem {
  label: string;
  amount: number;
}

export interface PackageDoc {
  id: string;
  name: string;
  kind: 'wedding' | 'booking';
  description: string;
  lineItems: LineItem[];
  totalAmount: number;
  advancePct: number;
  active: boolean;
}

function usePackages() {
  return useQuery({
    queryKey: ['packages'],
    queryFn: async (): Promise<PackageDoc[]> => {
      const snap = await getDocs(
        query(collection(clientDb, 'packages'), orderBy('name')),
      );
      return snap.docs.map((d) => {
        const raw = d.data() as Partial<PackageDoc>;
        return {
          id: d.id,
          name: raw.name ?? 'Untitled',
          kind: raw.kind === 'booking' ? 'booking' : 'wedding',
          description: raw.description ?? '',
          lineItems: raw.lineItems ?? [],
          totalAmount: raw.totalAmount ?? 0,
          advancePct: raw.advancePct ?? 30,
          active: raw.active !== false,
        };
      });
    },
  });
}

const BLANK: Omit<PackageDoc, 'id' | 'totalAmount'> = {
  name: '',
  kind: 'wedding',
  description: '',
  lineItems: [{ label: '', amount: 0 }],
  advancePct: 30,
  active: true,
};

export default function PackagesPage() {
  const { data: packages, isLoading, isError, refetch } = usePackages();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<PackageDoc, 'id' | 'totalAmount'>>(BLANK);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const visible = useMemo(
    () => (packages ?? []).filter((p) => (showArchived ? true : p.active)),
    [packages, showArchived],
  );

  const total = form.lineItems.reduce(
    (sum, i) => sum + (Number.isFinite(i.amount) ? i.amount : 0),
    0,
  );

  function startNew() {
    setEditingId(null);
    setForm({ ...BLANK, lineItems: [{ label: '', amount: 0 }] });
    setError(null);
    setShowForm(true);
  }

  function startEdit(pkg: PackageDoc) {
    setEditingId(pkg.id);
    setForm({
      name: pkg.name,
      kind: pkg.kind,
      description: pkg.description,
      lineItems: pkg.lineItems.length
        ? pkg.lineItems
        : [{ label: '', amount: 0 }],
      advancePct: pkg.advancePct,
      active: pkg.active,
    });
    setError(null);
    setShowForm(true);
  }

  async function handleSave() {
    const cleaned = form.lineItems
      .map((i) => ({ label: i.label.trim(), amount: Math.round(i.amount || 0) }))
      .filter((i) => i.label.length > 0);

    if (!form.name.trim()) {
      setError('Give the package a name, like "Wedding — 2 day full coverage".');
      return;
    }
    if (cleaned.length === 0) {
      setError('Add at least one line, for example "Photography — 60000".');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await callFn('savePackage', {
        packageId: editingId ?? undefined,
        name: form.name.trim(),
        kind: form.kind,
        description: form.description.trim(),
        lineItems: cleaned,
        advancePct: form.advancePct,
        active: form.active,
      });
      setShowForm(false);
      setEditingId(null);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive(pkg: PackageDoc) {
    const verb = pkg.active ? 'archive' : 'restore';
    if (!window.confirm(`${pkg.active ? 'Archive' : 'Restore'} "${pkg.name}"?`))
      return;
    try {
      await callFn('archivePackage', {
        packageId: pkg.id,
        active: !pkg.active,
      });
      await refetch();
    } catch {
      setError(`Could not ${verb} the package`);
    }
  }

  return (
    <>
      <AdminTopbar
        title="Packages"
        sub="Saved prices you can drop into any quotation"
      />

      <div className="p-6 space-y-5">
        {isError && <LoadError subject="packages" retry={() => { void refetch(); }} />}
        <div className="flex items-center gap-3">
          <button
            onClick={startNew}
            className="btn-primary flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add package
          </button>
          <label className="flex items-center gap-2 text-xs text-gray-400 ml-auto cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Show archived
          </label>
        </div>

        {error && !showForm && (
          <p className="text-sm text-red-400">{error}</p>
        )}

        {showForm && (
          <Panel>
            <PanelHeader
              title={editingId ? 'Edit package' : 'Add package'}
              sub="Add each thing you charge for on its own line. The total adds up automatically."
            />
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-gray-400 mb-1.5">
                    Package name
                  </label>
                  <input
                    className="input-field"
                    placeholder="Wedding — 2 day full coverage"
                    value={form.name}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, name: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1.5">
                    Used for
                  </label>
                  <select
                    className="input-field"
                    value={form.kind}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        kind: e.target.value as 'wedding' | 'booking',
                      }))
                    }
                  >
                    <option value="wedding">Weddings</option>
                    <option value="booking">Single sessions</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1.5">
                  Short note (optional — the customer sees this)
                </label>
                <input
                  className="input-field"
                  placeholder="2 photographers, 1 video team, 1 album"
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs text-gray-400">
                  What you are charging for
                </label>
                {form.lineItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      className="input-field flex-1"
                      placeholder="Photography"
                      value={item.label}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          lineItems: f.lineItems.map((li, i) =>
                            i === idx ? { ...li, label: e.target.value } : li,
                          ),
                        }))
                      }
                    />
                    <div className="relative w-40">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">
                        ₹
                      </span>
                      <input
                        className="input-field pl-7"
                        inputMode="numeric"
                        placeholder="60000"
                        value={item.amount === 0 ? '' : item.amount}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            lineItems: f.lineItems.map((li, i) =>
                              i === idx
                                ? {
                                    ...li,
                                    amount:
                                      parseInt(
                                        e.target.value.replace(/\D/g, ''),
                                        10,
                                      ) || 0,
                                  }
                                : li,
                            ),
                          }))
                        }
                      />
                    </div>
                    <button
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          lineItems:
                            f.lineItems.length === 1
                              ? [{ label: '', amount: 0 }]
                              : f.lineItems.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-2 text-gray-500 hover:text-red-400"
                      title="Remove this line"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      lineItems: [...f.lineItems, { label: '', amount: 0 }],
                    }))
                  }
                  className="btn-subtle text-xs flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add another line
                </button>
              </div>

              <div className="flex items-end gap-6 pt-2 border-t border-white/5">
                <div>
                  <label className="block text-xs text-gray-400 mb-1.5">
                    Advance to collect
                  </label>
                  <div className="relative w-28">
                    <input
                      className="input-field pr-7"
                      inputMode="numeric"
                      value={form.advancePct}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          advancePct: Math.min(
                            100,
                            parseInt(e.target.value.replace(/\D/g, ''), 10) || 0,
                          ),
                        }))
                      }
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">
                      %
                    </span>
                  </div>
                </div>
                <div className="ml-auto text-right">
                  <p className="text-xs text-gray-400">Package total</p>
                  <p className="text-2xl font-semibold text-[#C9A84C]">
                    {formatCurrency(total)}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    Advance {formatCurrency(Math.round((total * form.advancePct) / 100))}
                  </p>
                </div>
              </div>

              {error && <p className="text-sm text-red-400">{error}</p>}

              <div className="flex items-center gap-2">
                <button
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="btn-primary flex items-center gap-2 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  {editingId ? 'Save changes' : 'Create package'}
                </button>
                <button
                  onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                    setError(null);
                  }}
                  className="btn-subtle"
                >
                  Cancel
                </button>
              </div>
            </div>
          </Panel>
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 text-gray-400 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading packages…
          </div>
        ) : !isError && visible.length === 0 ? (
          <Panel>
            <div className="p-10 text-center">
              <Package className="w-8 h-8 mx-auto mb-3 text-gray-600" />
              <p className="text-gray-300 font-medium">No packages yet</p>
              <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
                Save your usual prices once. Then every quotation is two clicks
                instead of typing all the amounts again.
              </p>
              <button onClick={startNew} className="btn-primary mt-4">
                Create your first package
              </button>
            </div>
          </Panel>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            {visible.map((pkg) => (
              <Panel key={pkg.id}>
                <div className="p-5">
                  <div className="flex items-start gap-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium text-gray-100">{pkg.name}</h3>
                        {!pkg.active && (
                          <span className="badge bg-gray-500/20 text-gray-400">
                            archived
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {pkg.kind === 'wedding' ? 'Weddings' : 'Single sessions'}
                        {pkg.description ? ` · ${pkg.description}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => startEdit(pkg)}
                        className="p-1.5 text-gray-500 hover:text-gray-200"
                        title="Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => void toggleArchive(pkg)}
                        className="p-1.5 text-gray-500 hover:text-gray-200"
                        title={pkg.active ? 'Archive' : 'Restore'}
                      >
                        {pkg.active ? (
                          <Archive className="w-3.5 h-3.5" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1">
                    {pkg.lineItems.map((li, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between text-sm"
                      >
                        <span className="text-gray-400">{li.label}</span>
                        <span className="text-gray-300 tabular-nums">
                          {formatCurrency(li.amount)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between">
                    <span className="text-xs text-gray-500">
                      Advance {pkg.advancePct}%
                    </span>
                    <span className="text-lg font-semibold text-[#C9A84C] tabular-nums">
                      {formatCurrency(pkg.totalAmount)}
                    </span>
                  </div>
                </div>
              </Panel>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
