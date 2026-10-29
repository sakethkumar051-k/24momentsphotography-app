'use client';

import { cloneElement, useEffect, useId, useRef, useState, type FormEvent, type ReactElement } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDrive, Plus, Pencil, X, Loader2, Search } from 'lucide-react';
import { adminGet, adminSend } from '@/lib/admin-fetch';
import { belongsToDisk, diskUsage, type DiskFolder, type StorageDisk, type StorageTarget } from '@/lib/disk-storage';

export type StoragePanelTarget = { kind: 'booking'; bookingId: string } | { kind: 'weddingEvent'; weddingId: string; eventId: string };
interface StorageData { disks: StorageDisk[]; records: DiskFolder[]; targets: StorageTarget[] }
const fieldClass = 'w-full min-w-0 rounded-lg border border-[#2A2A3A] bg-[#0F0F17] px-3 py-2.5 text-sm text-[#F5F2EA] outline-none focus:border-gold/70';
const keyFor = (record: DiskFolder) => record.parentType === 'weddingEvent' || record.weddingId ? `weddingEvent:${record.weddingId}:${record.weddingEventId || record.parentId?.split('__')[1]}` : `booking:${record.bookingId}`;
const targetKey = (target?: StoragePanelTarget) => !target ? '' : target.kind === 'booking' ? `booking:${target.bookingId}` : `weddingEvent:${target.weddingId}:${target.eventId}`;
const number = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 3 });

export function DiskStorageWorkspace({ target, onToast }: { target?: StoragePanelTarget; onToast?: (message: string, type: 'success' | 'error') => void }) {
  const queryClient = useQueryClient();
  const query = useQuery<StorageData>({ queryKey: ['disk-storage'], retry: 1, queryFn: async () => {
    const response = await adminGet('/api/admin/disk-storage');
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Could not load storage.');
    return body;
  } });
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [diskFilter, setDiskFilter] = useState('');
  const diskFilterId = useId();
  const [editor, setEditor] = useState<{ kind: 'disk'; record: StorageDisk | null } | { kind: 'folder'; record: DiskFolder | null } | null>(null);
  const [notice, setNotice] = useState('');
  const data = query.data;
  const disks = data?.disks ?? [];
  const records = data?.records ?? [];
  const targets = data?.targets ?? [];
  const shown = records.filter(record => {
    if (target && keyFor(record) !== targetKey(target)) return false;
    if (!showArchived && record.archived) return false;
    const disk = disks.find(d => belongsToDisk(record, d));
    if (diskFilter && disk?.id !== diskFilter) return false;
    const project = targets.find(t => t.key === keyFor(record));
    return [record.folderPath, record.bookingRef, record.diskName, record.driveNumber, record.physicalLocation, record.notes, disk?.name, disk?.physicalLocation, project?.label].join(' ').toLowerCase().includes(search.toLowerCase());
  });
  function saved(kind: string) {
    setEditor(null);
    setNotice(`${kind === 'disk' ? 'Disk' : 'Folder'} saved.`);
    onToast?.('Storage saved', 'success');
    void queryClient.invalidateQueries({ queryKey: ['disk-storage'] });
  }
  return <section className="space-y-4 min-w-0">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-base font-semibold text-[#F5F2EA] flex items-center gap-2"><HardDrive className="h-4 w-4 text-gold" />{target ? 'Data storage' : 'Disks & folders'}</h2><p className="mt-1 max-w-2xl text-xs text-gray-400">Track disk locations, logical folder paths and recorded GB. Saving here does not create folders or move files on a computer.</p></div>
      <div className="flex flex-wrap gap-2">{target ? <Link href="/storage" className="btn-ghost text-xs px-3 py-2">Manage disks</Link> : <button className="btn-ghost text-xs px-3 py-2" disabled={!data} onClick={() => setEditor({ kind: 'disk', record: null })}>Register disk</button>}<button className="btn-gold flex items-center gap-1 text-xs px-3 py-2 disabled:opacity-40" disabled={!data || !disks.some(d => !d.archived)} onClick={() => setEditor({ kind: 'folder', record: null })}><Plus className="w-3.5 h-3.5" />Add folder</button></div>
    </div>
    <p role="status" className="text-xs text-emerald-400">{notice}</p>
    {query.isLoading && <p className="text-sm text-gray-400">Loading disk register…</p>}
    {query.isError && <div role="alert" className="rounded-lg border border-red-500/30 p-3 text-sm text-red-300">{query.error.message}<button onClick={() => void query.refetch()} className="ml-3 underline">Retry</button></div>}
    {data && <>
      {!disks.length && <p className="rounded-xl border border-[#2A2A3A] p-4 text-sm text-gray-400">Register a disk with its capacity before adding folders. Existing storage records remain below; edit them to link a disk and record GB.</p>}
      {!target && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{disks.filter(d => showArchived || !d.archived).map(disk => {
        const usage = diskUsage(disk, records);
        return <article key={disk.id} className="min-w-0 rounded-xl border border-[#2A2A3A] bg-[#121214] p-4">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words font-medium text-[#F5F2EA]">{disk.name}{disk.archived && ' · Archived'}</h3><p className="mt-1 break-words text-xs text-gray-400">Drive {disk.driveNumber || '—'} · {disk.physicalLocation || 'Location not recorded'}</p></div><button aria-label={`Edit disk ${disk.name}`} onClick={() => setEditor({ kind: 'disk', record: disk })} className="shrink-0 rounded p-2 text-gray-400 hover:text-gold"><Pencil className="h-4 w-4" /></button></div>
          <p className="mt-4 text-sm text-[#F5F2EA]">{number(usage.usedGb)} <span className="text-gray-500">/ {number(disk.capacityGb)} GB recorded</span></p><progress className="mt-2 h-1.5 w-full accent-[#C9A84C]" aria-label={`${disk.name} recorded usage`} value={Math.min(usage.usedGb, disk.capacityGb)} max={disk.capacityGb} /><p className="mt-2 text-xs text-gray-400">{number(usage.freeGb)} GB free · {usage.folderCount} folders</p>
          {!!usage.unknownCount && <p className="mt-2 text-xs text-amber-300">{usage.unknownCount} legacy folders have unknown GB. Free space is an estimate until their sizes are entered.</p>}
          <button className="mt-3 text-xs text-gold underline" onClick={() => setDiskFilter(disk.id)}>View folders</button>
        </article>;
      })}</div>}
      <div className="flex flex-wrap items-center gap-3"><label className="relative min-w-0 flex-1"><span className="sr-only">Search folders and projects</span><Search className="absolute left-3 top-3 h-4 w-4 text-gray-500" /><input className={`${fieldClass} pl-9`} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search folders, projects, disks or locations" /></label><div className="w-full min-w-0 sm:w-auto sm:max-w-xs"><label htmlFor={diskFilterId} className="sr-only">Filter disk</label><select id={diskFilterId} className={fieldClass} value={diskFilter} onChange={e => setDiskFilter(e.target.value)}><option value="">All disks</option>{disks.map(d => <option key={d.id} value={d.id}>{d.name}{d.archived ? ' (archived)' : ''}</option>)}</select></div><label className="flex items-center gap-2 text-xs text-gray-400"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />Show archived</label></div>
      <p className="text-xs text-gray-500">Archiving keeps the record and its GB usage. Change GB only after the physical data size changes.</p>
      <div className="space-y-2">{shown.map(record => {
        const disk = disks.find(d => belongsToDisk(record, d));
        const project = targets.find(t => t.key === keyFor(record));
        return <article key={record.id} className="flex items-start justify-between gap-3 rounded-xl border border-[#2A2A3A] bg-[#121214] p-4"><div className="min-w-0"><p className="break-words text-sm font-medium text-[#F5F2EA]">{record.bookingRef || project?.label || record.bookingId || record.weddingId || 'Legacy storage record'}{record.archived && ' · Archived'}</p><p className="mt-1 break-words text-xs text-gray-400">{disk?.name || record.diskName || 'Unregistered disk'} · Drive {disk?.driveNumber || record.driveNumber || '—'} · {disk?.physicalLocation || record.physicalLocation || 'Location not recorded'}</p><p className="mt-2 break-all font-mono text-xs text-gray-300">{record.folderPath || 'Folder path not recorded'}</p><p className="mt-2 text-xs text-gold">{typeof record.sizeGb === 'number' ? `${number(record.sizeGb)} GB` : 'GB not recorded'}{!disk && ' · Register or link this disk'}</p>{record.notes && <p className="mt-2 whitespace-pre-wrap break-words text-xs text-gray-400">{record.notes}</p>}</div><button aria-label={`Edit folder ${record.folderPath || record.id}`} className="shrink-0 rounded p-2 text-gray-400 hover:text-gold" onClick={() => setEditor({ kind: 'folder', record })}><Pencil className="h-4 w-4" /></button></article>;
      })}{!shown.length && <p className="rounded-xl border border-dashed border-[#2A2A3A] py-10 text-center text-sm text-gray-400">No matching folders.</p>}</div>
    </>}
    {editor && data && <StorageEditor key={`${editor.kind}:${editor.record?.id || 'new'}`} editor={editor} disks={disks} targets={targets} target={target} onClose={() => setEditor(null)} onSaved={() => saved(editor.kind)} />}
  </section>;
}

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="min-w-0 space-y-1.5 text-xs text-gray-400"><label htmlFor={id} className="block">{label}</label>{cloneElement(children, { id })}</div>;
}
function StorageEditor({ editor, disks, targets, target, onClose, onSaved }: { editor: {kind: 'disk'; record: StorageDisk | null} | {kind: 'folder'; record: DiskFolder | null}; disks: StorageDisk[]; targets: StorageTarget[]; target?: StoragePanelTarget; onClose: () => void; onSaved: () => void }) {
  const record = editor.record;
  const isDisk = editor.kind === 'disk';
  const folder = !isDisk ? editor.record : null;
  const disk = isDisk ? editor.record : null;
  const [id] = useState(() => record?.id || crypto.randomUUID());
  const [name, setName] = useState(disk?.name || folder?.diskName || '');
  const [driveNumber, setDriveNumber] = useState(disk?.driveNumber || '');
  const [location, setLocation] = useState(disk?.physicalLocation || '');
  const [capacity, setCapacity] = useState(disk ? String(disk.capacityGb) : '');
  const [diskId, setDiskId] = useState(folder?.diskId || (folder ? disks.find(d => belongsToDisk(folder, d))?.id : '') || '');
  const [path, setPath] = useState(folder?.folderPath || '');
  const [size, setSize] = useState(typeof folder?.sizeGb === 'number' ? String(folder.sizeGb) : '');
  const [selectedTarget, setSelectedTarget] = useState(targetKey(target) || (folder ? keyFor(folder) : ''));
  const [projectSearch, setProjectSearch] = useState('');
  const [reference, setReference] = useState(folder?.bookingRef || '');
  const [notes, setNotes] = useState(folder?.notes || '');
  const [archived, setArchived] = useState(record?.archived ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(typeof document !== 'undefined' ? document.activeElement as HTMLElement : null);
  useEffect(() => {
    const previous = openerRef.current;
    const dialog = dialogRef.current;
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !dialog) return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]'));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    dialog?.addEventListener('keydown', trapFocus);
    return () => { dialog?.removeEventListener('keydown', trapFocus); previous?.focus(); };
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const chosen = targets.find(t => t.key === selectedTarget);
    if (!isDisk && !chosen) { setError('Choose an existing booking or wedding function.'); return; }
    setSaving(true); setError('');
    try {
      const data = isDisk ? { id, name, driveNumber, physicalLocation: location, capacityGb: Number(capacity), archived } : { id, diskId, folderPath: path, sizeGb: Number(size), ...chosen, bookingRef: reference, notes, archived };
      const response = await adminSend('/api/admin/disk-storage', { method: 'POST', json: { kind: editor.kind, data } });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not save storage. Please retry.');
      onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save storage. Please retry.'); }
    finally { setSaving(false); }
  }
  return <div ref={dialogRef} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-labelledby="storage-editor-title" onKeyDown={e => { if (e.key === 'Escape' && !saving) onClose(); }}><div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-[#2A2A3A] bg-[#121214] shadow-2xl"><div className="flex items-center justify-between border-b border-[#2A2A3A] px-5 py-4"><h3 id="storage-editor-title" className="font-semibold text-[#F5F2EA]">{record ? 'Edit' : 'New'} {isDisk ? 'disk' : 'folder record'}</h3><button aria-label="Close editor" className="p-2 text-gray-400 disabled:opacity-40" disabled={saving} onClick={onClose}><X className="h-4 w-4" /></button></div><form className="space-y-4 p-5" onSubmit={save}>
    <p className="text-xs text-gray-400">Metadata only. No local folders are created or deleted.</p>
    {isDisk ? <><Field label="Disk name"><input autoFocus className={fieldClass} required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></Field><div className="grid gap-3 sm:grid-cols-2"><Field label="Drive number"><input className={fieldClass} maxLength={80} value={driveNumber} onChange={e => setDriveNumber(e.target.value)} /></Field><Field label="Capacity (GB)"><input className={fieldClass} required type="number" min="0.001" max="10000000" step="0.001" value={capacity} onChange={e => setCapacity(e.target.value)} /></Field></div><Field label="Physical location"><input className={fieldClass} maxLength={240} value={location} onChange={e => setLocation(e.target.value)} /></Field></> : <>
      <Field label="Registered disk"><select autoFocus className={fieldClass} required value={diskId} onChange={e => setDiskId(e.target.value)}><option value="">Choose disk</option>{disks.filter(d => !d.archived || d.id === diskId).map(d => <option key={d.id} value={d.id}>{d.name} · {d.driveNumber || 'No drive number'}{d.archived ? ' (archived)' : ''}</option>)}</select></Field>
      {!target && <Field label="Search project or function"><input className={fieldClass} value={projectSearch} onChange={e => setProjectSearch(e.target.value)} placeholder="Customer, booking ID or function" /></Field>}
      <Field label="Linked booking / wedding function"><select className={fieldClass} required disabled={!!target} value={selectedTarget} onChange={e => setSelectedTarget(e.target.value)}><option value="">Choose a project or function</option>{targets.filter(t => t.key === selectedTarget || t.label.toLowerCase().includes(projectSearch.toLowerCase())).map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select></Field>
      <Field label="Folder path"><input className={fieldClass} required maxLength={1000} value={path} onChange={e => setPath(e.target.value)} placeholder="Weddings/2026/Couple/Reception" /></Field><Field label="Recorded data size (GB)"><input className={fieldClass} required type="number" min="0" max="10000000" step="0.001" value={size} onChange={e => setSize(e.target.value)} /></Field><Field label="Reference (optional)"><input className={fieldClass} maxLength={240} value={reference} onChange={e => setReference(e.target.value)} /></Field><Field label="Notes"><textarea className={fieldClass} rows={3} maxLength={4000} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
    </>}
    <label className="flex items-center gap-2 text-sm text-gray-400"><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} />Archived</label><p className="text-xs text-gray-500">Archived folders still count toward usage. Archived disks cannot receive new folders.</p>
    {error && <p role="alert" className="rounded-lg border border-red-500/30 p-3 text-sm text-red-300">{error}</p>}
    <div className="flex justify-end gap-2 pt-2"><button type="button" className="btn-ghost px-4 py-2 text-sm disabled:opacity-40" disabled={saving} onClick={onClose}>Cancel</button><button type="submit" className="btn-gold flex items-center gap-2 px-4 py-2 text-sm disabled:opacity-40" disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}{saving ? 'Saving…' : 'Save'}</button></div>
  </form></div></div>;
}
