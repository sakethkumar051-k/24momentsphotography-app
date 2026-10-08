'use client';

import { useEffect, useState, useMemo } from 'react';
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  deleteDoc,
  doc,
  getDocs,
} from 'firebase/firestore';
import { callFn } from '@/lib/call-fn';
import { clientDb } from '@/lib/firebase-client';
import type { WorkAssignmentDocument } from '@/types';
import {
  Loader2,
  Plus,
  Pencil,
  Trash2,
  Check,
  Play,
  Ban,
  X,
} from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';

type Target =
  | { kind: 'booking'; bookingId: string }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

interface Props {
  target: Target;
  onToast: (msg: string, type: 'success' | 'error') => void;
}

interface CrewOption {
  uid: string;
  name: string;
  role: string;
}

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-gray-500/20 text-gray-300',
  in_progress: 'bg-amber-500/20 text-amber-300',
  done: 'bg-emerald-500/20 text-emerald-300',
  blocked: 'bg-red-500/20 text-red-300',
};

const ROLE_LABELS: Record<string, string> = {
  photographer: 'Photographer',
  videographer: 'Videographer',
  editor: 'Editor',
  team_lead: 'Team Lead',
};

export function WorkAssignmentsPanel({ target, onToast }: Props) {
  const [assignments, setAssignments] = useState<WorkAssignmentDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<
    'new' | WorkAssignmentDocument | null
  >(null);

  const parentId = useMemo(
    () =>
      target.kind === 'booking'
        ? target.bookingId
        : `${target.weddingId}__${target.eventId}`,
    [target],
  );

  useEffect(() => {
    const q = query(
      collection(clientDb, 'workAssignments'),
      where('parentId', '==', parentId),
      orderBy('workDate', 'asc'),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAssignments(
          snap.docs.map(
            (d) => ({ id: d.id, ...d.data() } as WorkAssignmentDocument),
          ),
        );
        setLoading(false);
      },
      (err) => {
        console.warn('assignments listener', err);
        setLoading(false);
      },
    );
    return () => unsub();
  }, [parentId]);

  async function handleDelete(a: WorkAssignmentDocument) {
    if (
      !window.confirm(`Delete "${a.title}"?\n\nThis cannot be undone.`)
    )
      return;
    try {
      await deleteDoc(doc(clientDb, 'workAssignments', a.id));
      onToast('Assignment deleted', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete';
      onToast(msg, 'error');
    }
  }

  async function setStatus(
    a: WorkAssignmentDocument,
    status: WorkAssignmentDocument['status'],
  ) {
    try {
      await callFn('setWorkAssignmentStatus', { assignmentId: a.id, status });
      onToast(`Marked as ${status.replace('_', ' ')}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update';
      onToast(msg, 'error');
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500 uppercase tracking-wider">
          Assignments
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
      ) : assignments.length === 0 ? (
        <p className="text-sm text-gray-500 italic">
          No assignments yet. Click <span className="text-gold">+ Add</span> to
          schedule editor or crew work.
        </p>
      ) : (
        <div className="space-y-2">
          {assignments.map((a) => (
            <div
              key={a.id}
              className="bg-[#0F0F17] rounded-lg border border-[#2A2A3A]/60 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] capitalize',
                        STATUS_COLORS[a.status] ?? 'bg-gray-500/20 text-gray-300',
                      )}
                    >
                      {a.status.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-gray-500">
                      {a.workDate ? formatDate(a.workDate) : ''}
                    </span>
                  </div>
                  <p className="text-sm text-[#F5F2EA] mt-1 truncate">{a.title}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {ROLE_LABELS[a.assigneeRole] ?? a.assigneeRole} ·{' '}
                    {a.assigneeName}
                  </p>
                  {a.description && (
                    <p className="text-xs text-gray-400 mt-1 whitespace-pre-wrap">
                      {a.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setEditing(a)}
                    className="p-1.5 rounded text-gray-400 hover:text-gold hover:bg-white/5"
                    title="Edit"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(a)}
                    className="p-1.5 rounded text-gray-400 hover:text-red-400 hover:bg-white/5"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-[#2A2A3A]/60">
                <StatusButton
                  active={a.status === 'in_progress'}
                  onClick={() => setStatus(a, 'in_progress')}
                  icon={<Play className="w-3 h-3" />}
                  label="Start"
                />
                <StatusButton
                  active={a.status === 'done'}
                  onClick={() => setStatus(a, 'done')}
                  icon={<Check className="w-3 h-3" />}
                  label="Done"
                />
                <StatusButton
                  active={a.status === 'blocked'}
                  onClick={() => setStatus(a, 'blocked')}
                  icon={<Ban className="w-3 h-3" />}
                  label="Blocked"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <AssignmentEditorModal
          target={target}
          assignment={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            onToast(
              editing === 'new' ? 'Assignment created' : 'Assignment updated',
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

function StatusButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-1 px-2 py-1 rounded text-[11px] transition-colors',
        active
          ? 'bg-gold/20 text-gold'
          : 'text-gray-400 hover:text-[#F5F2EA] hover:bg-white/5',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function AssignmentEditorModal({
  target,
  assignment,
  onClose,
  onSaved,
  onError,
}: {
  target: Target;
  assignment: WorkAssignmentDocument | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (msg: string) => void;
}) {
  const isEdit = assignment !== null;
  const [crew, setCrew] = useState<CrewOption[]>([]);
  const [loadingCrew, setLoadingCrew] = useState(true);
  const [assigneeUid, setAssigneeUid] = useState(
    assignment?.assigneeUid ?? '',
  );
  const [title, setTitle] = useState(assignment?.title ?? '');
  const [description, setDescription] = useState(
    assignment?.description ?? '',
  );
  const initialDate = assignment?.workDate?.toDate?.() ?? new Date();
  const [dateStr, setDateStr] = useState(
    `${initialDate.getFullYear()}-${String(initialDate.getMonth() + 1).padStart(2, '0')}-${String(initialDate.getDate()).padStart(2, '0')}`,
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(
          query(
            collection(clientDb, 'users'),
            where('isActive', '==', true),
          ),
        );
        if (cancelled) return;
        const opts: CrewOption[] = [];
        snap.docs.forEach((d) => {
          const data = d.data();
          if (
            data.role === 'photographer' ||
            data.role === 'videographer' ||
            data.role === 'editor' ||
            data.role === 'team_lead'
          ) {
            opts.push({
              uid: d.id,
              name: data.name ?? 'Crew',
              role: data.role,
            });
          }
        });
        opts.sort((a, b) => a.name.localeCompare(b.name));
        setCrew(opts);
      } catch (err) {
        console.warn('load crew', err);
      } finally {
        if (!cancelled) setLoadingCrew(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const canSave =
    !saving &&
    !!assigneeUid &&
    title.trim().length > 0 &&
    !!dateStr;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    try {
      const [y, m, d] = dateStr.split('-').map((s) => parseInt(s, 10));
      const dt = new Date(y, m - 1, d, 12, 0, 0);
      const payload: Record<string, unknown> = {
        parentType: target.kind === 'booking' ? 'booking' : 'weddingEvent',
        assigneeUid,
        title: title.trim(),
        description: description.trim(),
        workDateMillis: dt.getTime(),
      };
      if (target.kind === 'booking') {
        payload.bookingId = target.bookingId;
      } else {
        payload.weddingId = target.weddingId;
        payload.eventId = target.eventId;
      }
      if (assignment) {
        payload.assignmentId = assignment.id;
      }
      await callFn('upsertWorkAssignment', payload);
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save';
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
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-full max-w-md bg-[#121214] border border-[#2A2A3A] rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#2A2A3A]">
          <h3 className="text-sm font-semibold text-[#F5F2EA]">
            {isEdit ? 'Edit assignment' : 'New assignment'}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Crew member
            </label>
            <select
              value={assigneeUid}
              onChange={(e) => setAssigneeUid(e.target.value)}
              disabled={loadingCrew}
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
            >
              <option value="">
                {loadingCrew ? 'Loading…' : 'Select crew member'}
              </option>
              {crew.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.name} — {ROLE_LABELS[c.role] ?? c.role}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Title
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Color grade reel 1"
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50"
            />
          </div>
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Work date
            </label>
            <input
              type="date"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
            />
          </div>
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Notes (optional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Specifics about deliverables, drives, deadlines"
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[80px]"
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
