import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/auth';
import { isSameRequestOrigin } from '@/lib/request-origin';
import { defineFn, FnError } from '@/lib/api-fn';
import { loadCrew } from '@/lib/admin-list-data';
import { mapAdminDocs } from '@/lib/admin-finance-data';
import { addPayment, validateCost, sameCostRequest, CREW_ROLES, type StudioCost } from '@/lib/studio-operations';
export const dynamic = 'force-dynamic';
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const amount = z.number().int().min(0).max(100_000_000_000);
const parentType = z.enum(['wedding','booking']);
const costSchema = z.object({id,kind:z.enum(['freelance','salary','expense','travel']),description:z.string().trim().min(1).max(300),amountPaise:amount,parentType:parentType.optional(),parentId:id.optional(),functionId:id.optional(),personId:id.optional(),personName:z.string().trim().max(150).optional(),period:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),allocations:z.array(z.object({parentType,parentId:id,amountPaise:amount})).max(100).default([]),billablePaise:amount.default(0)}).strict();
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('create'),cost:costSchema}),
 z.object({action:z.literal('pay'),id,payment:z.object({id,amountPaise:amount.positive(),note:z.string().trim().max(200).default('')})}),
 z.object({action:z.literal('leaveDecision'),id,status:z.enum(['approved','rejected'])}),
]);
export async function GET() {
 if(!await verifyAdmin()) return NextResponse.json({error:'Unauthorized'},{status:401});
 const [costs,attendance,leaves,bookings,weddings,members,installments]=await Promise.all([
  adminDb.collection('studioCosts').get(),adminDb.collection('studioAttendance').get(),adminDb.collection('studioLeaves').get(),adminDb.collection('bookings').select('customerName','price','quotation','advance').get(),adminDb.collection('weddings').select('customerName','coupleName','brideName','groomName','price','quotation','advance').get(),loadCrew(),adminDb.collection('installments').select('bookingId','weddingId','status','amount').get(),
 ]);
 const rows=(s:typeof costs)=>s.docs.map(d=>({...d.data(),id:d.id}));
 const attendanceRows=await Promise.all(attendance.docs.map(async d=>{const shifts=await d.ref.collection('shifts').orderBy('clockedInAt','desc').limit(30).get();return {...d.data(),id:d.id,shifts:rows(shifts)};}));
 return NextResponse.json({costs:rows(costs),attendance:attendanceRows,leaves:rows(leaves),bookings:mapAdminDocs(bookings),weddings:mapAdminDocs(weddings),members,installments:mapAdminDocs(installments)});
}
const post=defineFn(async(ctx,input)=>{
 try {
 if(input.action==='create') {
  const c=validateCost({...input.cost,payments:[]});
  if(!!c.parentId!==!!c.parentType) throw new Error('Select a project type and project');
  const recordId=c.kind==='salary' ? `salary_${c.personId}_${c.period}` : c.id;
  const ref=adminDb.collection('studioCosts').doc(recordId);
  await adminDb.runTransaction(async tx=>{
   const old=await tx.get(ref);
   if(old.exists) {
    const prior=old.data()!;
    if(prior.requestId===c.id) { if(!sameCostRequest(prior as StudioCost,c)) throw new Error('Request reference already used with different details'); return; }
    throw new Error('This salary period already exists for the team member');
   }
   const targets=[...(c.parentId ? [{parentType:c.parentType!,parentId:c.parentId}] : []),...(c.allocations ?? [])];
   for(const target of targets) {
    const targetRef=adminDb.collection(target.parentType==='wedding'?'weddings':'bookings').doc(target.parentId);
    if(!(await tx.get(targetRef)).exists) throw new Error('Project no longer exists');
    if(c.functionId && c.parentId===target.parentId) {
     if(target.parentType!=='wedding' || !(await tx.get(targetRef.collection('events').doc(c.functionId))).exists) throw new Error('Function not found in this wedding');
    }
   }
   if(c.functionId && !c.parentId) throw new Error('Function requires a wedding');
   if(c.personId) { const p=(await tx.get(adminDb.collection('users').doc(c.personId))).data(); if(!p || !CREW_ROLES.includes(p.role) || p.isActive===false) throw new Error('Choose an active crew member'); }
   tx.create(ref,{...c,id:recordId,requestId:c.id,...(c.personId ? {personName:(await tx.get(adminDb.collection('users').doc(c.personId))).data()?.name ?? c.personName ?? ''} : {}),createdAt:new Date().toISOString(),createdBy:ctx.uid});
  });
  return {id:recordId};
 }
 if(input.action==='pay') {
  const ref=adminDb.collection('studioCosts').doc(input.id);
  await adminDb.runTransaction(async tx=>{
   const snap=await tx.get(ref); if(!snap.exists) throw new Error('Cost not found');
   const c=snap.data() as StudioCost;
   const payments=addPayment(c,{...input.payment,paidAt:new Date().toISOString(),recordedBy:ctx.uid});
   tx.update(ref,{payments});
  });
 } else {
  const ref=adminDb.collection('studioLeaves').doc(input.id);
  await adminDb.runTransaction(async tx=>{const snap=await tx.get(ref); if(!snap.exists) throw new Error('Leave request not found'); if(snap.data()?.status!== 'pending') { if(snap.data()?.status===input.status) return; throw new Error('Leave request has already been decided'); } tx.update(ref,{status:input.status,decidedBy:ctx.uid,decidedAt:new Date().toISOString()});});
 }
 return {success:true};
 } catch(e) { throw new FnError(e instanceof Error ? e.message : 'Could not save operations record',409); }
},{schema,requireRole:'admin'});

export async function POST(request: NextRequest) {
 if(!isSameRequestOrigin(request)) return NextResponse.json({error:'Cross-origin request rejected'},{status:403});
 return post(request);
}
