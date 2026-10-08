'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import type { StorageRecordDocument } from '@/types';
import { HardDrive, Plus, Pencil, Trash2, X, Loader2 } from 'lucide-react';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';

type Target =
  | { kind: 'booking'; bookingId: string }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

interface Props {
  target: Target;
  onToast: (msg: string, type: 'success' | 'error') => void;
}

interface FormState {
  bookingRef: string;
  diskName: string;
  driveNumber: string;
  physicalLocation: string;
  folderPath: string;
  notes: string;
}

const blankForm: FormState = {
  bookingRef: '',
  diskName: '',
  driveNumber: '',
  physicalLocation: '',
  folderPath: '',
  notes: '',
};

export function StorageRecordPanel({ target, onToast }: Props) {
  const adminUid = useAdminAuthUid();
  const [records, setRecords] = useState<StorageRecordDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<
    'new' | StorageRecordDocument | null
  >(null);

  const parentId =
    target.kind === 'booking'
      ? target.bookingId
      : `${target.weddingId}__${target.eventId}`;

  useEffect(() => {
    // Bookings still use the legacy `bookingId` field; new wedding-event
    // records use `parentId` so we listen on both axes.
    const q =
      target.kind === 'booking'
        ? query(
            collection(clientDb, 'storageRecords'),
            where('bookingId', '==', target.bookingId),
          )
        : query(
            collection(clientDb, 'storageRecords'),
            where('parentId', '==', parentId),
          );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRecords(
          snap.docs.map(
            (d) => ({ id: d.id, ...d.data() } as StorageRecordDocument),
          ),
        );
        setLoading(false);
      },
      (err) => {
        console.warn('storage records listener', err);
        setLoading(false);
      },
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parentId]);

  async function handleDelete(r: StorageRecordDocument) {
    if (
      !window.confirm(`Delete storage record "${r.diskName}"?`)
    )
      return;
    try {
      await deleteDoc(doc(clientDb, 'storageRecords', r.id));
      onToast('Storage record deleted', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Delete failed';
      onToast(msg, 'error');
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
          <HardDrive className="w-3.5 h-3.5" />
          Hard disks
        </p>
        <button
          onClick={() => setEditing('new')}
          className="text-xs text-gold hover:text-gold-light flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : records.length === 0 ? (
        <p className="text-sm text-gray-500 italic">
          No storage records — add one so the assigned crew can find this
          event&apos;s data.
        </p>
      ) : (
        <div className="space-y-2">
          {records.map((r) => (
            <div
              key={r.id}
              className="bg-[#0F0F17] rounded-lg border border-[#2A2A3A]/60 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#F5F2EA]">
                    {r.diskName}{' '}
                    <span className="text-gray-500 text-xs">
                      #{r.driveNumber}
                    </span>
                  </p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {r.physicalLocation}
                  </p>
                  {r.folderPath && (
                    <p className="text-[11px] font-mono text-gray-400 mt-1 break-all">
                      {r.folderPath}
                    </p>
                  )}
                  {r.notes && (
                    <p className="text-xs text-gray-400 mt-1 whitespace-pre-wrap">
                      {r.notes}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setEditing(r)}
                    className="p-1.5 rounded text-gray-400 hover:text-gold hover:bg-white/5"
                    title="Edit"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(r)}
                    className="p-1.5 rounded text-gray-400 hover:text-red-400 hover:bg-white/5"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <RecordEditorModal
          target={target}
          parentId={parentId}
          adminUid={adminUid}
          record={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            onToast(
              editing === 'new' ? 'Storage record added' : 'Storage record updated',
              'success',
            );
            setEditing(null);
          }}
          onError={(m) => onToast(m, 'error')}
        />
      )}
    </div>
  );
}

function RecordEditorModal({
  target,
  parentId,
  adminUid,
  record,
  onClose,
  onSaved,
  onError,
}: {
  target: Target;
  parentId: string;
  adminUid: string | null | undefined;
  record: StorageRecordDocument | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (m: string) => void;
}) {
  const isEdit = record !== null;
  const [form, setForm] = useState<FormState>(
    record
      ? {
          bookingRef: record.bookingRef ?? '',
          diskName: record.diskName ?? '',
          driveNumber: record.driveNumber ?? '',
          physicalLocation: record.physicalLocation ?? '',
          folderPath: record.folderPath ?? '',
          notes: record.notes ?? '',
        }
      : blankForm,
  );
  const [saving, setSaving] = useState(false);

  const canSave =
    !saving && form.diskName.trim().length > 0 && !!adminUid;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    try {
      if (record) {
        await updateDoc(doc(clientDb, 'storageRecords', record.id), {
          ...form,
          updatedAt: serverTimestamp(),
        });
      } else {
        const base = {
          ...form,
          createdByAdminId: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (target.kind === 'booking') {
          await addDoc(collection(clientDb, 'storageRecords'), {
            ...base,
            bookingId: target.bookingId,
            parentType: 'booking',
            parentId,
            weddingId: null,
            weddingEventId: null,
          });
        } else {
          await addDoc(collection(clientDb, 'storageRecords'), {
            ...base,
            bookingId: null,
            parentType: 'weddingEvent',
            parentId,
            weddingId: target.weddingId,
            weddingEventId: target.eventId,
          });
        }
      }
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      onError(msg);
    } finally {
      setSaving(false);
    }
  }

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((s) => ({ ...s, [k]: e.target.value }));

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-50 animate-fade-in"
        onClick={onClose}
      />
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-full max-w-md bg-[#121214] border border-[#2A2A3A] rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#2A2A3A]">
          <h3 className="text-sm font-semibold text-[#F5F2EA]">
            {isEdit ? 'Edit storage record' : 'New storage record'}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          {(
            [
              ['bookingRef', 'Reference'],
              ['diskName', 'Disk name'],
              ['driveNumber', 'Drive #'],
              ['physicalLocation', 'Physical location'],
              ['folderPath', 'Folder path'],
            ] as const
          ).map(([k, label]) => (
            <div key={k}>
              <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
                {label}
              </label>
              <input
                value={form[k]}
                onChange={set(k)}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50"
              />
            </div>
          ))}
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Notes
            </label>
            <textarea
              value={form.notes}
              onChange={set('notes')}
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[60px]"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-[#2A2A3A]">
          <button onClick={onClose} className="btn-ghost py-2 px-4 text-sm">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!canSave}
            className="btn-gold py-2 px-4 text-sm flex items-center gap-2 disabled:opacity-40"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving…
              </>
            ) : isEdit ? (
              'Save'
            ) : (
              'Create'
            )}
          </button>
        </div>
      </div>
    </>
  );
}
