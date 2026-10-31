const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const rulesPath = require.resolve('@firebase/rules-unit-testing', { paths: [path.resolve(__dirname, '../../admin')] });
const sdk = require(require.resolve('firebase/firestore', { paths: [path.dirname(rulesPath)] }));
const { initializeTestEnvironment, assertSucceeds, assertFails } = require(rulesPath);

async function environment(suffix) {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  return initializeTestEnvironment({ projectId: `demo-mobile-flows-${suffix}-${process.pid}`, firestore: {host,port:Number(port),rules:fs.readFileSync(path.resolve(__dirname,'../../firestore.rules'),'utf8')} });
}
test('customer gallery and rating queries comply with real ownership rules', {skip:!process.env.FIRESTORE_EMULATOR_HOST}, async()=>{
  const env=await environment('customer');
  const {doc,setDoc,collection,query,where,getDocs}=sdk;
  try {
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      for(const [ref,data] of Object.entries({
        'users/customer':{role:'customer',isActive:true},
        'bookings/b':{customerId:'customer'},'weddings/w':{customerId:'customer'},
        'deliveries/booking':{bookingId:'b',released:true,photoUrls:['booking.jpg']},
        'deliveries/event':{weddingId:'w',parentId:'w__e',released:true,photoUrls:['event.jpg']},
        'ratings/own':{customerId:'customer',bookingId:'b',stars:4},
      })) await setDoc(doc(db,ref),data);
    });
    const db=env.authenticatedContext('customer').firestore();
    await assertFails(getDocs(query(collection(db,'deliveries'),where('bookingId','==','b'))));
    assert.equal((await assertSucceeds(getDocs(query(collection(db,'deliveries'),where('bookingId','==','b'),where('released','==',true))))).size,1);
    await assertFails(getDocs(query(collection(db,'deliveries'),where('parentId','==','w__e'),where('released','==',true))));
    assert.equal((await assertSucceeds(getDocs(query(collection(db,'deliveries'),where('parentId','==','w__e'),where('weddingId','==','w'),where('released','==',true))))).size,1);
    await assertFails(getDocs(query(collection(db,'ratings'),where('bookingId','==','b'))));
    assert.equal((await assertSucceeds(getDocs(query(collection(db,'ratings'),where('bookingId','==','b'),where('customerId','==','customer'))))).size,1);
  } finally { await env.clearFirestore();await env.cleanup(); }
});
test('real mobile event sessions atomically start, recover, complete, and reject stale cancellation', {skip:!process.env.FIRESTORE_EMULATOR_HOST}, async()=>{
  const env=await environment('crew');
  const {doc,setDoc,getDoc,collection,getDocs,Timestamp}=sdk;
  try{
    const team={teamLeadId:null,teamLeadName:null,photographerIds:['crew'],photographerNames:['Crew'],videographerIds:[],videographerNames:[]};
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();await setDoc(doc(db,'users/crew'),{role:'photographer',isActive:true});
      await setDoc(doc(db,'weddings/w/events/e'),{weddingId:'w',eventType:'wedding',customLabel:null,eventDate:Timestamp.now(),startTime:'10:00',endTime:'18:00',location:'Venue',locationCoords:null,photosDelivered:false,videosDelivered:false,notes:'',quotedPrice:null,status:'team_assigned',brideSide:team,groomSide:{...team,photographerIds:[],photographerNames:[]}});
    });
    const db=env.authenticatedContext('crew').firestore();const mod={exports:{}};
    new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../lib/wedding-work-session.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(id=>id==='firebase/firestore'?sdk:{db},mod,mod.exports);
    const input={uid:'crew',weddingId:'w',eventId:'e'};
    const [first,second]=await Promise.all([mod.exports.startWeddingWorkSession(input),mod.exports.startWeddingWorkSession(input)]);
    assert.equal(first,second);assert.equal((await getDoc(doc(db,'weddings/w/events/e'))).data().status,'in_progress');
    await mod.exports.completeWeddingWorkSession({...input,workLogId:first,hoursWorked:7.5,notes:'Coverage complete'});
    assert.equal((await getDoc(doc(db,'weddings/w/events/e'))).data().status,'completed');
    assert.equal((await getDoc(doc(db,'workLogs',first))).data().hoursWorked,7.5);
    await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'weddings/w/events/e'),{status:'cancelled'},{merge:true}));
    await assert.rejects(mod.exports.startWeddingWorkSession(input),/cannot start/);
  }finally{await env.clearFirestore();await env.cleanup();}
});
