'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { adminGet, adminSend } from '@/lib/admin-fetch';
import { cn } from '@/lib/utils';
import { emailError, nameError, passwordError, phoneError } from '@/lib/validators';
import AdminTopbar from '@/components/ui/AdminTopbar';
import LoadError from '@/components/studio/LoadError';
import DeleteRecordButton from '@/components/DeleteRecordButton';
import {
  UserPlus,
  X,
  ToggleLeft,
  ToggleRight,
  Award,
  Search,
  Phone,
  Mail,
  Camera,
  Loader2,
} from 'lucide-react';

type TeamRole =
  | 'team_lead'
  | 'photographer'
  | 'videographer'
  | 'editor';

const ROLE_OPTIONS: { value: TeamRole | ''; label: string }[] = [
  { value: '', label: 'All Team' },
  { value: 'team_lead', label: 'Team Leads' },
  { value: 'photographer', label: 'Photographers' },
  { value: 'videographer', label: 'Videographers' },
  { value: 'editor', label: 'Editors' },
];

const ROLE_LABELS: Record<TeamRole, string> = {
  team_lead: 'Team Lead',
  photographer: 'Photographer',
  videographer: 'Videographer',
  editor: 'Editor',
};

interface PhotographerRow {
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: TeamRole;
  capabilities?: TeamRole[];
  isActive: boolean;
  createdAt: unknown;
  bookingCount?: number;
}

function useTeamMembers() {
  return useQuery({
    queryKey: ['team-members'],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await adminGet('/api/admin/crew');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ||
            `Failed to load crew (${res.status})`,
        );
      }
      const json = (await res.json()) as { members: PhotographerRow[] };
      return json.members ?? [];
    },
  });
}

export default function PhotographersPage() {
  const { data: photographers, isLoading, isError, refetch } = useTeamMembers();
  const queryClient = useQueryClient();
  const [showAddModal, setShowAddModal] = useState<null | TeamRole>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [editMember, setEditMember] = useState<PhotographerRow | null>(null);
  const [certModal, setCertModal] = useState<PhotographerRow | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<TeamRole | ''>('');
  const [deleteNotice, setDeleteNotice] = useState<{ message: string; ok: boolean } | null>(null);

  const toggleActive = useMutation({
    mutationFn: async ({
      uid,
      isActive,
    }: {
      uid: string;
      isActive: boolean;
    }) => {
      const res = await adminSend('/api/admin/crew', {
        method: 'PATCH',
        json: { uid, isActive: !isActive },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error || 'Could not update crew member',
        );
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['team-members'] }),
  });

  function handleToggleActive(p: PhotographerRow) {
    toggleActive.mutate({ uid: p.uid, isActive: p.isActive });
  }

  const filtered = photographers?.filter((p) => {
    if (roleFilter && p.role !== roleFilter && !p.capabilities?.includes(roleFilter)) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.name?.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q) ||
      p.phone?.includes(q)
    );
  });

  return (
    <div className="flex flex-col h-full animate-fade-in">
      <AdminTopbar
        title="Crew"
        sub={`${photographers?.length ?? 0} members · roles, contact details and assignments`}
        actions={
          <div className="relative">
            <button
              onClick={() => setAddMenuOpen((v) => !v)}
              className="flex items-center gap-[6px] px-[14px] py-[8px] rounded-[8px] font-display text-[12px] font-semibold"
              style={{ background: '#C9A84C', color: '#1a1408' }}
            >
              <UserPlus className="w-[12px] h-[12px]" strokeWidth={2.5} />
              Add team member
            </button>
            {addMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setAddMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-56 bg-[#121214] border border-[#2A2A3A] rounded-xl shadow-2xl z-40 overflow-hidden">
                  {(Object.keys(ROLE_LABELS) as TeamRole[]).map((role) => (
                    <button
                      key={role}
                      onClick={() => {
                        setAddMenuOpen(false);
                        setShowAddModal(role);
                      }}
                      className="w-full text-left px-4 py-2.5 text-sm text-[#F5F2EA] hover:bg-[#1A1A26] transition-colors"
                    >
                      Add {ROLE_LABELS[role]}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        }
      />

      {/* Filter strip */}
      <div
        className="flex flex-wrap items-center gap-[8px] shrink-0"
        style={{
          padding: '12px 28px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        {ROLE_OPTIONS.map((opt) => {
          const active = roleFilter === opt.value;
          const count = photographers?.filter(
            (p) => !opt.value || p.role === opt.value || p.capabilities?.includes(opt.value),
          ).length;
          return (
            <button
              key={opt.value}
              onClick={() => setRoleFilter(opt.value as TeamRole | '')}
              className="text-[11.5px] font-medium transition-colors flex items-center gap-[6px]"
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                background: active ? 'rgba(201,168,76,0.10)' : 'transparent',
                color: active ? '#C9A84C' : '#A1A1AC',
                border: `1px solid ${
                  active ? 'rgba(201,168,76,0.18)' : 'rgba(255,255,255,0.12)'
                }`,
              }}
            >
              {opt.label}
              {typeof count === 'number' && (
                <span
                  className="text-[10px] tabular-nums"
                  style={{
                    padding: '1px 5px',
                    borderRadius: 999,
                    background: active ? 'rgba(201,168,76,0.20)' : 'rgba(255,255,255,0.05)',
                    color: active ? '#C9A84C' : '#8A8A95',
                  }}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
        <div className="relative ml-auto min-w-[260px]">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-[14px] h-[14px]"
            style={{ color: '#8A8A95' }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search team members…"
            className="w-full outline-none"
            style={{
              background: 'rgba(255,255,255,0.035)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 8,
              padding: '7px 12px 7px 32px',
              fontSize: 12,
              color: '#F5F2EA',
            }}
          />
        </div>
      </div>

      <div className="flex-1 overflow-auto" style={{ padding: 22 }}>

      {toggleActive.isError && <p role="alert" className="mb-4 text-red-300">{toggleActive.error.message}</p>}
      {deleteNotice && <p role="status" className={cn('mb-4', deleteNotice.ok ? 'text-emerald-300' : 'text-red-300')}>{deleteNotice.message}</p>}
      <p className="mb-4 text-xs text-gray-400">Archive removes access and future assignment eligibility while retaining job and payment history. Restore reactivates the same member. Delete permanently removes the member’s sign-in and profile.</p>
      {isError && <LoadError subject="team members" retry={() => { void refetch(); }} />}
      {/* Table */}
      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table aria-label="photographers" className="studio-mobile-table w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 uppercase tracking-wider border-b border-white/5">
                <th className="px-5 py-3">Member</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Contact</th>
                <th className="px-5 py-3">Bookings</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading
                ? Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="table-row">
                      <td className="px-5 py-4" colSpan={6}>
                        <div className="h-4 bg-white/5 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                : filtered?.map((p) => (
                    <tr key={p.uid} className="table-row">
                      <td data-label="Team member" className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-gold/20 to-purple/20 flex items-center justify-center">
                            <Camera className="w-4 h-4 text-gold" />
                          </div>
                          <div>
                            <p className="text-[#F5F2EA] font-medium">{p.name}</p>
                          </div>
                        </div>
                      </td>
                      <td data-label="Role" className="px-5 py-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] bg-gold/10 text-gold border border-gold/20">
                          {ROLE_LABELS[p.role] ?? p.role}
                        </span>
                        <p className="mt-1 text-xs text-gray-400">{p.capabilities?.filter(r => r !== p.role).map(r => ROLE_LABELS[r]).join(' · ')}</p>
                      </td>
                      <td data-label="Contact" className="px-5 py-4">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-gray-300 flex items-center gap-1.5">
                            <Mail className="w-3 h-3 text-gray-500" />
                            {p.email}
                          </span>
                          <span className="text-gray-400 flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-gray-500" />
                            {p.phone}
                          </span>
                        </div>
                      </td>
                      <td data-label="Bookings" className="px-5 py-4">
                        <span className="text-[#F5F2EA] font-semibold">
                          {(p.role === 'photographer' || p.capabilities?.includes('photographer')) ? (p.bookingCount ?? 0) : '—'}
                        </span>
                      </td>
                      <td data-label="Status" className="px-5 py-4">
                        <span
                          className={cn(
                            'badge',
                            p.isActive
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-red-500/20 text-red-400',
                          )}
                        >
                          {p.isActive ? 'Active' : 'Archived'}
                        </span>
                      </td>
                      <td data-label="Actions" className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-1">
                          <button onClick={() => setEditMember(p)} className="p-2 rounded-lg text-gold hover:bg-white/10" aria-label={`Edit ${p.name}`}>Edit</button>
                          <button
                            onClick={() => handleToggleActive(p)}
                            disabled={toggleActive.isPending}
                            className="p-2 rounded-lg hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA] transition-colors disabled:opacity-50"
                            aria-label={`${p.isActive ? 'Archive' : 'Restore'} ${p.name}`}
                            title={p.isActive ? 'Archive' : 'Restore'}
                          >
                            <span className="flex items-center gap-1.5 text-xs">
                              {p.isActive ? (
                                <ToggleRight className="w-5 h-5 text-emerald-400" />
                              ) : (
                                <ToggleLeft className="w-5 h-5" />
                              )}
                              {p.isActive ? 'Archive' : 'Restore'}
                            </span>
                          </button>
                          <DeleteRecordButton
                            what={`team member ${p.name}`}
                            warning="Their sign-in and profile are removed. Past jobs and payments stay in the records."
                            endpoint="/api/admin/crew"
                            body={{ uid: p.uid }}
                            onError={(message) => setDeleteNotice({ message, ok: false })}
                            onDeleted={async () => {
                              await Promise.all([
                                queryClient.invalidateQueries({ queryKey: ['team-members'] }),
                                queryClient.invalidateQueries({ queryKey: ['studio-operations'] }),
                              ]);
                              setDeleteNotice({ message: `${p.name} was deleted.`, ok: true });
                            }}
                          />
                          {(p.role === 'photographer' || p.capabilities?.includes('photographer')) && (
                            <button
                              onClick={() => setCertModal(p)}
                              className="p-2 rounded-lg hover:bg-white/10 text-gray-400 hover:text-gold transition-colors"
                              aria-label={`Generate certificate for ${p.name}`}
                              title="Generate Certificate"
                            >
                              <Award className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
              {!isLoading && !isError && filtered?.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-sm text-gray-400">
                    {searchQuery || roleFilter ? 'No team members match this search or filter.' : 'No team members yet. Use “Add team member” to invite your first one.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>

      {editMember && <EditTeamMemberModal member={editMember} onClose={() => setEditMember(null)} />}
      {/* Add Team Member Modal */}
      {showAddModal && (
        <AddTeamMemberModal
          role={showAddModal}
          onClose={() => setShowAddModal(null)}
        />
      )}

      {/* Certificate Modal */}
      {certModal && (
        <CertificateModal
          photographer={certModal}
          onClose={() => setCertModal(null)}
        />
      )}
    </div>
  );
}

function EditTeamMemberModal({member,onClose}:{member:PhotographerRow;onClose:()=>void}) {
  const qc=useQueryClient();
  const [name,setName]=useState(member.name);
  const [phone,setPhone]=useState(member.phone);
  const [role,setRole]=useState(member.role);
  const [capabilities,setCapabilities]=useState<TeamRole[]>(member.capabilities ?? []);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function save(e:React.FormEvent) {
    e.preventDefault();const invalid=nameError(name)||phoneError(phone,{optional:true});if(invalid){setError(invalid);return;}setBusy(true);setError('');
    try {
      const response=await adminSend('/api/admin/crew',{method:'PATCH',json:{uid:member.uid,name,phone,role,capabilities}});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not update member');
      await Promise.all([qc.invalidateQueries({queryKey:['team-members']}),qc.invalidateQueries({queryKey:['studio-operations']})]);onClose();
    } catch(e) {setError(e instanceof Error?e.message:'Could not update member');} finally {setBusy(false);}
  }
  return <Modal title="Edit team member" onClose={()=>{if(!busy)onClose();}}><form onSubmit={save} className="space-y-4">
    {error&&<p role="alert" className="text-red-300">{error}</p>}
    <label className="block text-sm text-gray-400">Name<input required minLength={2} maxLength={150} className="input-base mt-1" value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="block text-sm text-gray-400">Phone<input type="tel" maxLength={20} className="input-base mt-1" value={phone} onChange={e=>setPhone(e.target.value)}/></label>
    <p className="text-sm text-gray-400 break-all">Sign-in email: {member.email}</p>
    <label className="block text-sm text-gray-400">Primary role<select className="input-base mt-1" value={role} onChange={e=>setRole(e.target.value as TeamRole)}>{Object.entries(ROLE_LABELS).map(([r,label])=><option key={r} value={r}>{label}</option>)}</select></label>
    <fieldset className="space-y-2"><legend className="mb-2 text-sm text-gray-400">Additional assignment capabilities</legend>{(Object.keys(ROLE_LABELS) as TeamRole[]).map(r=><label key={r} className="flex gap-2 text-sm"><input type="checkbox" checked={capabilities.includes(r)} onChange={e=>setCapabilities(current=>e.target.checked?[...current,r]:current.filter(x=>x!==r))}/>{ROLE_LABELS[r]}</label>)}</fieldset>
    {role==='team_lead'&&member.role!=='team_lead'&&<p className="text-xs text-gray-400">Promotion also retains the member’s current {ROLE_LABELS[member.role].toLowerCase()} capability.</p>}
    <div className="flex gap-3"><button type="button" className="btn-ghost flex-1" disabled={busy} onClick={onClose}>Cancel</button><button className="btn-gold flex-1" disabled={busy}>{busy?'Saving…':'Save changes'}</button></div>
  </form></Modal>;
}

// ─── Add Team Member Modal ─────────────────────────────────
function AddTeamMemberModal({
  role,
  onClose,
}: {
  role: TeamRole;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const first =
      nameError(form.name) ||
      emailError(form.email) ||
      phoneError(form.phone) ||
      passwordError(form.password, 8);
    if (first) {
      setError(first);
      return;
    }
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/team-members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create');

      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal title={`Add ${ROLE_LABELS[role]}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="bg-error/10 border border-error/30 rounded-lg px-4 py-3 text-sm text-error">
            {error}
          </div>
        )}
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Full Name"
          required
          className="input-base"
        />
        <input
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          placeholder="Email Address"
          required
          className="input-base"
        />
        <input
          type="tel"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          placeholder="Phone Number"
          required
          className="input-base"
        />
        <input
          type="password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          placeholder="Password (min 8 characters)"
          required
          minLength={8}
          className="input-base"
        />
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-ghost flex-1">
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="btn-gold flex-1 flex items-center justify-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Create
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Certificate Modal ─────────────────────────────────────
function CertificateModal({
  photographer,
  onClose,
}: {
  photographer: PhotographerRow;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [certDate, setCertDate] = useState(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
  );

  async function generateCertificate() {
    setLoading(true);
    try {
      const issued = await adminSend('/api/fn/generateCertificate', {
        method: 'POST', json: { photographerId: photographer.uid, issuedOn: certDate },
      });
      const result = await issued.json();
      if (!issued.ok) throw new Error(result.error || 'Could not issue certificate');
      const download = await adminGet(result.documentPath);
      if (!download.ok) throw new Error('Certificate issued. Please try downloading it again.');
      const url = URL.createObjectURL(await download.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `certificate-${result.certificateId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      onClose();
    } catch (err) {
      console.error('Certificate generation failed:', err);
      alert(err instanceof Error ? err.message : 'Failed to generate certificate. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal title="Generate Certificate" onClose={onClose}>
      <div className="space-y-4">
        <div>
          <p className="text-sm text-gray-400">Photographer</p>
          <p className="text-[#F5F2EA] font-medium mt-1">{photographer.name}</p>
        </div>
        <div>
          <label className="text-sm text-gray-400 block mb-1">
            Certificate Date
          </label>
          <input
            type="date"
            value={certDate}
            onChange={(e) => setCertDate(e.target.value)}
            className="input-base"
          />
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-ghost flex-1">
            Cancel
          </button>
          <button
            onClick={generateCertificate}
            disabled={loading || !certDate}
            className="btn-gold flex-1 flex items-center justify-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <Award className="w-4 h-4" />
            Generate PDF
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Reusable Modal Shell ──────────────────────────────────
function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panel=useRef<HTMLDivElement>(null);
  const close=useRef(onClose);close.current=onClose;
  const titleId=useId();
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null;
    panel.current?.querySelector<HTMLElement>('input, select, button')?.focus();
    const keyboard=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();close.current();}
      if(event.key!=='Tab')return;
      const targets=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href]')??[]);
      if(!targets.length)return;
      const first=targets[0],last=targets[targets.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',keyboard);
    return ()=>{document.removeEventListener('keydown',keyboard);previous?.focus();};
  },[]);
  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-40 animate-fade-in"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className="glass-card w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 animate-slide-in-up bg-navy-light/95 backdrop-blur-xl">
          <div className="flex items-center justify-between mb-6">
            <h3 id={titleId} className="text-lg font-semibold text-[#F5F2EA]">{title}</h3>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          {children}
        </div>
      </div>
    </>
  );
}
