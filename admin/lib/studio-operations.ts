/** Operations money is integer paise. Salary allocations distribute a single obligation. */
export type ParentType = 'wedding' | 'booking';
export interface Allocation { parentType: ParentType; parentId: string; amountPaise: number }
export interface CostPayment { id: string; amountPaise: number; paidAt?: string; note?: string; recordedBy?: string }
export interface StudioCost {
 id: string; kind: 'freelance' | 'salary' | 'expense' | 'travel'; description: string;
 amountPaise: number; payments: CostPayment[]; parentType?: ParentType; parentId?: string;
 functionId?: string; personId?: string; personName?: string; period?: string;
 allocations?: Allocation[]; billablePaise?: number; createdAt?: string;
}
export const CREW_ROLES = ['team_lead','photographer','videographer','editor'];
export function canAccessAttendance(role: string, caller: string, owner: string) { return CREW_ROLES.includes(role) && caller === owner; }
export function money(n: number) { if (!Number.isSafeInteger(n) || n < 0 || n > 100_000_000_000) throw new Error('Amount must be nonnegative integer paise within the supported limit'); return n; }
export function validateCost(c: StudioCost) {
 money(c.amountPaise); money(c.billablePaise ?? 0);
 if (!!c.parentId !== !!c.parentType) throw new Error('Select a project type and project');
 if(c.functionId && (c.parentType!=='wedding' || !c.parentId)) throw new Error('Function requires a wedding');
 if (c.kind !== 'travel' && c.billablePaise) throw new Error('Only travel has a billable tracking amount');
 if (c.kind === 'freelance' && (!c.personName || !c.parentId)) throw new Error('Freelance fees require a person and project');
 if (c.kind === 'salary') {
  if (!c.personId || !/^\d{4}-(0[1-9]|1[0-2])$/.test(c.period ?? '')) throw new Error('Salary needs a team member and calendar month');
  if (c.parentId) throw new Error('Use salary allocations instead of a direct project');
  const seen = new Set<string>(); let allocated = 0;
  for (const a of c.allocations ?? []) { const key = `${a.parentType}:${a.parentId}`; if (seen.has(key)) throw new Error('Duplicate salary allocation'); seen.add(key); allocated += money(a.amountPaise); }
  if (allocated > c.amountPaise) throw new Error('Salary allocations exceed salary');
 } else if (c.allocations?.length) throw new Error('Only salary can have allocations');
 return c;
}
export function addPayment(c: StudioCost, p: CostPayment) {
 money(p.amountPaise); if (p.amountPaise === 0) throw new Error('Payment must be positive');
 const existing = c.payments.find(x => x.id === p.id);
 if (existing) { if(existing.amountPaise !== p.amountPaise || (existing.note ?? '') !== (p.note ?? '')) throw new Error('Payment reference already used with different details'); return c.payments; }
 if(c.payments.reduce((s,x)=>s+x.amountPaise,0)+p.amountPaise > c.amountPaise) throw new Error('Payment exceeds outstanding amount');
 if(c.payments.length >= 200) throw new Error('Payment history limit reached');
 return [...c.payments,p];
}
export function projectSummary(costs: StudioCost[], type: ParentType, id: string, revenuePaise: number, receivedPaise: number) {
 let committedPaise=0, paidPaise=0, travelBillablePaise=0;
 for(const c of costs) {
  const amount = c.kind === 'salary' ? (c.allocations ?? []).filter(a=>a.parentType===type && a.parentId===id).reduce((s,a)=>s+a.amountPaise,0) : c.parentType===type && c.parentId===id ? c.amountPaise : 0;
  committedPaise += amount;
  const paid=c.payments.reduce((s,p)=>s+p.amountPaise,0);
  paidPaise += c.kind==='salary' ? c.amountPaise ? Number(BigInt(paid)*BigInt(amount)/BigInt(c.amountPaise)) : 0 : amount ? paid : 0;
  if(c.kind==='travel' && c.parentType===type && c.parentId===id) travelBillablePaise += c.billablePaise ?? 0;
 }
 return {revenuePaise,receivedPaise,unpaidClientPaise:Math.max(0,revenuePaise-receivedPaise),committedPaise,paidPaise,duePaise:committedPaise-paidPaise,profitPaise:revenuePaise-committedPaise,cashBalancePaise:receivedPaise-paidPaise,travelBillablePaise};
}
export function clockTransition(state: {clockedInAt?: string | null; clockedOutAt?: string | null}, action: 'in'|'out', now: string) {
 const active=!!state.clockedInAt && !state.clockedOutAt;
 if(action==='in') { if(active) throw new Error('Already clocked in'); return {clockedInAt:now,clockedOutAt:null}; }
 if(!active) throw new Error('Clock in before clocking out');
 return {clockedInAt:state.clockedInAt!,clockedOutAt:now};
}

/** Optional operational amounts accept zero; payment entry remains positive. */
export function parseOperationsRupees(value: string): number | null {
 const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim() || '0');
 if(!match) return null;
 const n = Number(match[1])*100 + Number((match[2] ?? '').padEnd(2,'0'));
 return Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000_000 ? n : null;
}
/** Compare the original obligation, ignoring payments and server audit metadata. */
export function sameCostRequest(a: StudioCost, b: StudioCost): boolean {
 const fields = (c: StudioCost) => [c.kind,c.description,c.amountPaise,c.parentType ?? '',c.parentId ?? '',c.functionId ?? '',c.personId ?? '',c.personId ? '' : c.personName ?? '',c.period ?? '',c.billablePaise ?? 0,(c.allocations ?? []).map(x=>[x.parentType,x.parentId,x.amountPaise])];
 return JSON.stringify(fields(a)) === JSON.stringify(fields(b));
}
