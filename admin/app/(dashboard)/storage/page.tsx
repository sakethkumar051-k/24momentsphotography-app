'use client';

import { useState, useMemo, useEffect, useRef, Component, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminGet, adminSend } from '@/lib/admin-fetch';
import { formatDate, shortId, cn } from '@/lib/utils';
import AdminTopbar from '@/components/ui/AdminTopbar';
import { GearAssetsPanel } from '@/components/GearAssetsPanel';
import {
  HardDrive,
  Plus,
  Search,
  Edit3,
  X,
  Loader2,
  FolderOpen,
  MapPin,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

type StorageTab = 'disks' | 'gear';

class PanelErrorBoundary extends Component<
  { children: ReactNode; fallback: string },
  { message: string | null }
> {
  state = { message: null as string | null };
  static getDerivedStateFromError(err: Error) {
    return { message: err.message || 'Something went wrong' };
  }
  render() {
    if (this.state.message) {
      return (
        <p className="text-sm text-red-400 py-6">
          {this.props.fallback}: {this.state.message}
        </p>
      );
    }
    return this.props.children;
  }
}

// ─── Types ──────────────────────────────────────────────────
interface StorageRow {
  id: string;
  bookingId?: string | null;
  bookingRef: string;
  diskName: string;
  driveNumber: string;
  physicalLocation: string;
  folderPath: string;
  notes: string;
  parentType?: string;
  weddingId?: string | null;
  createdAt?: { toDate: () => Date };
  updatedAt?: { toDate: () => Date };
}

interface BookingSearchResult {
  id: string;
  customerName: string;
  serviceType: string;
  eventDate: { toDate: () => Date };
}

interface FormData {
  bookingId: string;
  bookingRef: string;
  diskName: string;
  driveNumber: string;
  physicalLocation: string;
  folderPath: string;
  notes: string;
}

const emptyForm: FormData = {
  bookingId: '',
  bookingRef: '',
  diskName: '',
  driveNumber: '',
  physicalLocation: '',
  folderPath: '',
  notes: '',
};

// ─── Hooks ──────────────────────────────────────────────────
function useStoragePageData() {
  return useQuery({
    queryKey: ['storage-page'],
    queryFn: async () => {
      const res = await adminGet('/api/admin/storage-records');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ||
            `Failed to load storage (${res.status})`,
        );
      }
      return (await res.json()) as {
        records: StorageRow[];
        bookings: BookingSearchResult[];
      };
    },
  });
}

// ─── Modal Input ────────────────────────────────────────────
function ModalInput({
  label,
  value,
  onChange,
  placeholder,
  required,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  required?: boolean;
  type?: string;
}) {
  return (
    <div>
      <label className="text-[11px] text-gray-500 uppercase tracking-wider font-medium mb-1.5 block">
        {label}
        {required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3.5 py-2.5 text-sm text-[#F5F2EA] placeholder:text-gray-600 outline-none transition-all focus:border-gold/50 focus:ring-2 focus:ring-gold/20"
      />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════
export default function StoragePage() {
  const { data, isLoading, isError, error } = useStoragePageData();
  const records = data?.records;
  const allBookings = data?.bookings;
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<StorageTab>('disks');
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<StorageRow | null>(null);
  const [form, setForm] = useState<FormData>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const filtered = useMemo(() => {
    if (!records) return [];
    if (!searchQuery) return records;
    const q = searchQuery.toLowerCase();
    return records.filter((r) => {
      const hay = [
        r.bookingRef,
        r.diskName,
        r.driveNumber,
        r.physicalLocation,
        r.bookingId,
        r.weddingId,
        r.folderPath,
      ]
        .map((v) => String(v ?? '').toLowerCase())
        .join(' ');
      return hay.includes(q);
    });
  }, [records, searchQuery]);

  function openAdd() {
    setEditingRecord(null);
    setForm(emptyForm);
    setShowModal(true);
  }

  function openEdit(record: StorageRow) {
    setEditingRecord(record);
    setForm({
      bookingId: record.bookingId ?? '',
      bookingRef: record.bookingRef,
      diskName: record.diskName,
      driveNumber: record.driveNumber,
      physicalLocation: record.physicalLocation,
      folderPath: record.folderPath,
      notes: record.notes,
    });
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaving(true);
    try {
      const res = await adminSend('/api/admin/storage-records', {
        method: editingRecord ? 'PATCH' : 'POST',
        json: editingRecord ? { id: editingRecord.id, ...form } : form,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error || 'Could not save record',
        );
      }
      queryClient.invalidateQueries({ queryKey: ['storage-page'] });
      setShowModal(false);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Could not save record',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col h-full animate-fade-in">
      {toast && (
        <div
          className={cn(
            'fixed top-6 right-6 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-xl text-sm font-medium shadow-2xl',
            toast.type === 'success'
              ? 'bg-emerald-500/20 border border-emerald-500/30 text-emerald-400'
              : 'bg-red-500/20 border border-red-500/30 text-red-400',
          )}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <AlertCircle className="w-4 h-4" />
          )}
          {toast.message}
        </div>
      )}

      <AdminTopbar
        title="Storage"
        sub={
          tab === 'disks'
            ? `${records?.length ?? 0} disk records`
            : 'Gear & kits'
        }
        actions={
          tab === 'disks' ? (
            <button
              onClick={openAdd}
              className="flex items-center gap-[6px] px-[14px] py-[8px] rounded-[8px] font-display text-[12px] font-semibold"
              style={{ background: '#C9A84C', color: '#1a1408' }}
            >
              <Plus className="w-[12px] h-[12px]" strokeWidth={2.5} />
              Add record
            </button>
          ) : undefined
        }
      />

      <div
        className="flex shrink-0"
        style={{
          padding: '0 22px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
          gap: 4,
        }}
      >
        {(
          [
            { id: 'disks' as const, label: 'Disks' },
            { id: 'gear' as const, label: 'Gear & kits' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className="text-[12px] font-medium transition-colors"
            style={{
              padding: '12px 14px',
              color: tab === t.id ? '#C9A84C' : '#A1A1AC',
              borderBottom:
                tab === t.id ? '2px solid #C9A84C' : '2px solid transparent',
              marginBottom: -1,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto" style={{ padding: 22 }}>
        {tab === 'gear' ? (
          <PanelErrorBoundary fallback="Gear panel failed">
            <GearAssetsPanel
              onToast={(message, type) => setToast({ message, type })}
            />
          </PanelErrorBoundary>
        ) : (
          <PanelErrorBoundary fallback="Storage list failed">
          <div className="space-y-[14px]">
            {isError && (
              <p className="text-sm text-red-400">
                {error instanceof Error
                  ? error.message
                  : 'Could not load storage records.'}
              </p>
            )}
            {/* Search */}
            <div className="relative max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by booking, disk, location..."
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none transition-all focus:border-gold/50 focus:ring-2 focus:ring-gold/20"
              />
            </div>

            {/* Table */}
            <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table aria-label="storage" className="studio-mobile-table w-full text-sm">
                  <thead>
                    <tr className="text-left bg-[#1A1A26]">
                      <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                        Booking
                      </th>
                      <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                        Disk / Drive
                      </th>
                      <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                        Location
                      </th>
                      <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                        Folder
                      </th>
                      <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                        Created
                      </th>
                      <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading
                      ? Array.from({ length: 4 }).map((_, i) => (
                          <tr key={i} className="border-b border-white/5">
                            <td className="px-5 py-4" colSpan={6}>
                              <div className="h-4 bg-white/5 rounded animate-pulse" />
                            </td>
                          </tr>
                        ))
                      : filtered.map((r) => (
                          <tr
                            key={r.id}
                            className="border-b border-white/5 hover:bg-[#1A1A26] transition-colors duration-150"
                          >
                            <td data-label="Booking" className="px-5 py-4">
                              <p className="text-[#F5F2EA] font-medium">
                                {r.bookingRef ||
                                  (r.weddingId
                                    ? `Wedding ${shortId(r.weddingId)}`
                                    : shortId(r.bookingId))}
                              </p>
                              <p className="text-xs text-gold/70 font-mono">
                                {r.parentType === 'weddingEvent'
                                  ? 'Wedding event'
                                  : shortId(r.bookingId)}
                              </p>
                            </td>
                            <td data-label="Disk / drive" className="px-5 py-4">
                              <div className="flex items-center gap-2">
                                <HardDrive className="w-4 h-4 text-gray-500" />
                                <div>
                                  <p className="text-gray-300">{r.diskName}</p>
                                  <p className="text-xs text-gray-500">
                                    Drive #{String(r.driveNumber ?? '—')}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td data-label="Location" className="px-5 py-4">
                              <span className="flex items-center gap-1.5 text-gray-300">
                                <MapPin className="w-3 h-3 text-gray-500" />
                                {r.physicalLocation || '—'}
                              </span>
                            </td>
                            <td data-label="Folder" className="px-5 py-4">
                              <span className="flex items-center gap-1.5 text-gray-400 font-mono text-xs">
                                <FolderOpen className="w-3 h-3 text-gray-500" />
                                {r.folderPath || '—'}
                              </span>
                            </td>
                            <td data-label="Created" className="px-5 py-4 text-gray-400">
                              {r.createdAt ? formatDate(r.createdAt) : '—'}
                            </td>
                            <td data-label="Actions" className="px-5 py-4">
                              <button
                                onClick={() => openEdit(r)}
                                className="p-2 rounded-lg hover:bg-white/10 text-gray-400 hover:text-gold transition-colors"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>

              {!isLoading && filtered.length === 0 && (
                <div className="text-center py-16 text-gray-500">
                  No storage records found.
                </div>
              )}
            </div>
          </div>
          </PanelErrorBoundary>
        )}
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <StorageModal
          isEditing={!!editingRecord}
          form={form}
          setForm={setForm}
          saving={saving}
          saveError={saveError}
          onSave={handleSave}
          onClose={() => {
            setSaveError(null);
            setShowModal(false);
          }}
        />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// STORAGE MODAL
// ═══════════════════════════════════════════════════════════════
function StorageModal({
  isEditing,
  form,
  setForm,
  saving,
  saveError,
  onSave,
  onClose,
}: {
  isEditing: boolean;
  form: FormData;
  setForm: React.Dispatch<React.SetStateAction<FormData>>;
  saving: boolean;
  saveError: string | null;
  onSave: (e: React.FormEvent) => void;
  onClose: () => void;
}) {
  const { data } = useStoragePageData();
  const allBookings = data?.bookings;
  const [bookingQuery, setBookingQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredBookings = useMemo(() => {
    if (!allBookings || !bookingQuery) return [];
    const q = bookingQuery.toLowerCase();
    return allBookings
      .filter((b) =>
        b.customerName?.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [allBookings, bookingQuery]);

  function selectBooking(b: BookingSearchResult) {
    setForm((prev) => ({
      ...prev,
      bookingId: b.id,
      bookingRef: `${b.customerName} — ${b.serviceType}`,
    }));
    setBookingQuery(`${b.customerName} — ${shortId(b.id)}`);
    setShowSuggestions(false);
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-40 animate-fade-in"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl w-full max-w-lg animate-slide-in-up shadow-2xl">
          {/* Modal Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#2A2A3A]">
            <h3
              className="text-lg font-semibold text-[#F5F2EA]"
              style={{ fontFamily: 'Outfit, sans-serif' }}
            >
              {isEditing ? 'Edit Record' : 'Add Storage Record'}
            </h3>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Modal Body */}
          <form onSubmit={onSave} className="p-6 space-y-4">
            {/* Searchable Booking ID */}
            <div className="relative">
              <label className="text-[11px] text-gray-500 uppercase tracking-wider font-medium mb-1.5 block">
                Booking <span className="text-red-400">*</span>
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input
                  ref={inputRef}
                  type="text"
                  value={bookingQuery || (form.bookingId ? `${form.bookingRef} — ${shortId(form.bookingId)}` : '')}
                  onChange={(e) => {
                    setBookingQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  placeholder="Search by customer name or booking ID..."
                  className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-[#F5F2EA] placeholder:text-gray-600 outline-none transition-all focus:border-gold/50 focus:ring-2 focus:ring-gold/20"
                />
              </div>

              {/* Suggestions dropdown */}
              {showSuggestions && filteredBookings.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-[#121214] border border-[#2A2A3A] rounded-lg max-h-48 overflow-y-auto z-10 shadow-xl">
                  {filteredBookings.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => selectBooking(b)}
                      className="w-full text-left px-4 py-2.5 hover:bg-[#1A1A26] transition-colors flex items-center justify-between"
                    >
                      <div>
                        <span className="text-sm text-[#F5F2EA]">{b.customerName}</span>
                        <span className="text-xs text-gray-500 ml-2 capitalize">
                          {b.serviceType}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-gold">
                        {shortId(b.id)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <ModalInput
                label="Disk Name"
                value={form.diskName}
                onChange={(v) => setForm({ ...form, diskName: v })}
                placeholder="e.g., WD 4TB"
                required
              />
              <ModalInput
                label="Drive Number"
                value={form.driveNumber}
                onChange={(v) => setForm({ ...form, driveNumber: v })}
                placeholder="e.g., D-003"
                required
              />
            </div>

            <ModalInput
              label="Physical Location"
              value={form.physicalLocation}
              onChange={(v) => setForm({ ...form, physicalLocation: v })}
              placeholder="e.g., Office Shelf B-2"
            />

            <ModalInput
              label="Folder Path"
              value={form.folderPath}
              onChange={(v) => setForm({ ...form, folderPath: v })}
              placeholder="e.g., /weddings/2026/kumar"
            />

            <div>
              <label className="text-[11px] text-gray-500 uppercase tracking-wider font-medium mb-1.5 block">
                Notes
              </label>
              <textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Optional notes..."
                rows={3}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3.5 py-2.5 text-sm text-[#F5F2EA] placeholder:text-gray-600 outline-none transition-all focus:border-gold/50 focus:ring-2 focus:ring-gold/20 resize-none"
              />
            </div>

            {saveError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {saveError}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-lg text-sm font-medium text-gray-400 hover:text-[#F5F2EA] hover:bg-white/5 transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !form.bookingId}
                className="btn-gold flex-1 flex items-center justify-center gap-2 text-sm disabled:opacity-40"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {isEditing ? 'Update' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
