const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
function load(records={},fail=false){
  const committed=[];let writes=0;
  const firestore={doc:(_,...parts)=>parts.join('/'),serverTimestamp:()=> 'server-time',runTransaction:async(_,fn)=>{
    const pending=[];
    const result=await fn({get:async ref=>({exists:()=>Object.hasOwn(records,ref),data:()=>records[ref]}),set:(ref,data)=>pending.push([ref,data]),update:(ref,data)=>pending.push([ref,{...records[ref],...data}])});
    writes=pending.length;if(fail)throw Error('network failed');for(const [ref,data]of pending){records[ref]=data;committed.push(ref);}return result;
  }};
  const file=path.resolve(__dirname,'../lib/wedding-work-session.ts');
  const mod={exports:{}};
  if(fs.existsSync(file))new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(id=>id==='firebase/firestore'?firestore:{db:{}},mod,mod.exports);
  return{api:mod.exports,records,committed,get writes(){return writes;}};
}
const ids={weddingId:'w',eventId:'e',uid:'crew'};
const event={status:'team_assigned',brideSide:{photographerIds:['crew'],videographerIds:[],teamLeadId:null},groomSide:{photographerIds:[],videographerIds:[],teamLeadId:null}};
test('starting an event commits the work log and event status together',async()=>{
  const db=load({'weddings/w/events/e':event});assert.equal(typeof db.api.startWeddingWorkSession,'function');
  const id=await db.api.startWeddingWorkSession(ids);
  assert.equal(db.records['weddings/w/events/e'].status,'in_progress');
  assert.equal(db.records[`workLogs/${id}`].photographerId,'crew');assert.equal(db.writes,2);
});
test('a failed event start leaves neither a changed event nor an orphan work log',async()=>{
  const db=load({'weddings/w/events/e':event},true);assert.equal(typeof db.api.startWeddingWorkSession,'function');
  await assert.rejects(db.api.startWeddingWorkSession(ids),/network/);assert.equal(db.records['weddings/w/events/e'].status,'team_assigned');assert.equal(db.committed.length,0);
});
test('duplicate event start recovers the same durable work log without creating another',async()=>{
  const db=load({'weddings/w/events/e':event});assert.equal(typeof db.api.startWeddingWorkSession,'function');
  const id=await db.api.startWeddingWorkSession(ids);const duplicate=await db.api.startWeddingWorkSession(ids);
  assert.equal(id,duplicate);assert.equal(Object.keys(db.records).filter(k=>k.startsWith('workLogs/')).length,1);
});
test('a cancellation racing the event screen prevents work from restarting',async()=>{
  const db=load({'weddings/w/events/e':{...event,status:'cancelled'}});assert.equal(typeof db.api.startWeddingWorkSession,'function');
  await assert.rejects(db.api.startWeddingWorkSession(ids),/cannot start|cancelled/i);assert.equal(db.committed.length,0);
});
test('completion records validated hours and closes work/event atomically',async()=>{
  const db=load({'weddings/w/events/e':event});assert.equal(typeof db.api.completeWeddingWorkSession,'function');
  const workLogId=await db.api.startWeddingWorkSession(ids);await db.api.completeWeddingWorkSession({...ids,workLogId,hoursWorked:4.5,notes:'Reception coverage'});
  assert.equal(db.records['weddings/w/events/e'].status,'completed');assert.equal(db.records[`workLogs/${workLogId}`].hoursWorked,4.5);assert.equal(db.records[`workLogs/${workLogId}`].submittedAt,'server-time');assert.equal(db.writes,2);
});
test('completion rejects another person’s work session',async()=>{
  const db=load({'weddings/w/events/e':{...event,status:'in_progress'},'workLogs/stolen':{photographerId:'other',parentId:'w__e',submittedAt:null}});assert.equal(typeof db.api.completeWeddingWorkSession,'function');
  await assert.rejects(db.api.completeWeddingWorkSession({...ids,workLogId:'stolen',hoursWorked:2,notes:''}),/session/i);assert.equal(db.committed.length,0);
});
