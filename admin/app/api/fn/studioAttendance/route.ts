import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { CREW_ROLES, clockTransition } from '@/lib/studio-operations';
const id=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v);return !isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;},'Invalid calendar date');
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('list')}).strict(),
 z.object({action:z.enum(['in','out']),requestId:id}).strict(),
 z.object({action:z.literal('leave'),requestId:id,start:day,end:day,reason:z.string().trim().min(1).max(500)}).strict(),
]);
export const POST=defineFn(async(ctx,input)=>{
 const stateRef=adminDb.collection('studioAttendance').doc(ctx.uid);
 if(input.action==='list') {
  const [state,leaves,shifts]=await Promise.all([stateRef.get(),adminDb.collection('studioLeaves').where('uid','==',ctx.uid).get(),stateRef.collection('shifts').orderBy('clockedInAt','desc').limit(30).get()]);
  return {state:state.data() ?? {},leaves:leaves.docs.map(d=>({...d.data(),id:d.id})),shifts:shifts.docs.map(d=>({...d.data(),id:d.id}))};
 }
 try {
 if(input.action==='leave') {
  if(input.end<input.start || (Date.parse(input.end)-Date.parse(input.start))/86400000>366) throw new Error('Choose an end date on or after the start, within one year');
  const ref=adminDb.collection('studioLeaves').doc(`${ctx.uid}_${input.requestId}`);
  await adminDb.runTransaction(async tx=>{const prior=await tx.get(ref);if(prior.exists) {const p=prior.data()!;if(p.start!==input.start||p.end!==input.end||p.reason!==input.reason)throw new Error('Request reference already used');return;} const profile=await tx.get(adminDb.collection('users').doc(ctx.uid)); tx.create(ref,{uid:ctx.uid,name:profile.data()?.name ?? '',start:input.start,end:input.end,reason:input.reason,status:'pending',createdAt:new Date().toISOString()});});
 } else {
  await adminDb.runTransaction(async tx=>{
   const requestRef=stateRef.collection('requests').doc(input.requestId);const prior=await tx.get(requestRef);
   if(prior.exists) {if(prior.data()?.action!==input.action)throw new Error('Request reference already used');return;}
   const state=await tx.get(stateRef);const data=state.data() ?? {};const profile=await tx.get(adminDb.collection('users').doc(ctx.uid));const now=new Date().toISOString();
   const next=clockTransition(data,input.action,now);
   const shiftId=input.action==='in'?input.requestId:data.shiftId;
   tx.set(stateRef,{...next,uid:ctx.uid,name:profile.data()?.name ?? '',shiftId});
   tx.set(stateRef.collection('shifts').doc(shiftId),{...next,uid:ctx.uid},{merge:true});
   tx.create(requestRef,{action:input.action,createdAt:now});
  });
 }
 return {success:true};
 } catch(e) {throw new FnError(e instanceof Error?e.message:'Attendance update failed',409);}
},{schema,requireRole:CREW_ROLES});
