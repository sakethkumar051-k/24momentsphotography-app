const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs'); const ts=require('typescript');
function setup() {
 const records=new Map([['weddings/w1',{status:'inquiry',customerId:'customer',quotation:{version:0}}],['weddings/w1/events/e1',{eventType:'other',customLabel:'Family celebration',serviceRequirements:{photography:2,cinematic:1}}]]);
 const reference=key=>({key,id:key.split('/').at(-1),collection:name=>({doc:id=>reference(key+'/'+name+'/'+id)}),get:async()=>({exists:records.has(key),data:()=>records.get(key)})});
 const writes=[];
 const db={collection:name=>({doc:id=>reference(name+'/'+id)}),batch:()=>({update:(ref,data)=>writes.push({key:ref.key,data}),commit:async()=>{for(const {key,data} of writes){const next={...records.get(key)};for(const [field,value] of Object.entries(data)){if(field.startsWith('quotation.'))next.quotation={...next.quotation,[field.slice(10)]:value};else next[field]=value;}records.set(key,next);}}})};
 db.runTransaction=async callback=>{const pending=[];const result=await callback({get:ref=>ref.get(),update:(ref,data)=>pending.push({key:ref.key,data})});for(const {key,data}of pending){writes.push({key,data});const next={...records.get(key)};for(const [field,value]of Object.entries(data)){if(field.startsWith('quotation.'))next.quotation={...next.quotation,[field.slice(10)]:value};else next[field]=value;}records.set(key,next);}return result;};
 const imports={'firebase-admin/firestore':{FieldValue:{serverTimestamp:()=> 'now'}},'@/lib/firebase-admin':{adminDb:db},'@/lib/api-fn':{FnError:class extends Error{constructor(message,status){super(message);this.status=status;}},defineFn:(fn,opts)=>async raw=>{try{return {status:200,data:await fn({},opts.schema.parse(raw))};}catch(e){return {status:e.status||400,error:e.message};}}},'@/lib/notifications':{sendPushNotification:async()=>{}}};
 const m={exports:{}}; new Function('require','module','exports',ts.transpileModule(fs.readFileSync(__dirname+'/../app/api/fn/sendQuotation/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(name=>imports[name]||require(name),m,m.exports);
 return {post:m.exports.POST,records,writes};
}
const input={weddingId:'w1',totalAmount:12000,eventPrices:[{eventId:'e1',price:12000}],notes:'Includes ceremony coverage'};
test('sent wedding quotation snapshots function names and requested quantities for accepted preview',async()=>{
 const h=setup();assert.equal((await h.post(input)).status,200);const quote=h.records.get('weddings/w1').quotation;
 assert.equal(quote.lineItems.length,1);assert.match(quote.lineItems[0].label,/Family celebration/);assert.match(quote.lineItems[0].label,/photography × 2/i);assert.equal(quote.lineItems[0].amount,12000);assert.equal(quote.version,1);
 h.records.get('weddings/w1/events/e1').customLabel='Changed later';assert.match(quote.lineItems[0].label,/Family celebration/);
});
test('invalid quote sums, duplicate functions, and nonexistent functions never write',async()=>{
 for(const patch of [{totalAmount:1},{eventPrices:[{eventId:'e1',price:6000},{eventId:'e1',price:6000}]},{eventPrices:[{eventId:'missing',price:12000}]}]){const h=setup();assert.notEqual((await h.post({...input,...patch})).status,200);assert.equal(h.writes.length,0);}
});

test('client-billable travel is an explicit immutable line item counted once in quote total',async()=>{
 const h=setup();assert.equal((await h.post({...input,totalAmount:15000,travelAmount:3000})).status,200);
 const q=h.records.get('weddings/w1').quotation;assert.equal(q.totalAmount,15000);assert.deepEqual(q.lineItems.at(-1),{label:'Travel',amount:3000});assert.equal(q.lineItems.reduce((sum,item)=>sum+item.amount,0),15000);
 const invalid=setup();assert.notEqual((await invalid.post({...input,travelAmount:-1})).status,200);assert.equal(invalid.writes.length,0);
});
