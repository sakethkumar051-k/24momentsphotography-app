const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const mod = { exports: {} };
const file = require('node:path').resolve(__dirname, '../lib/studio-operations.ts');
if (fs.existsSync(file)) new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(require,mod,mod.exports);
const op = mod.exports;
const cost = {id:'c',kind:'freelance',parentType:'wedding',parentId:'w',amountPaise:10000,payments:[{id:'p',amountPaise:3000}]};
test('committed fees and cash paid are distinct, and travel does not inflate contract revenue',()=>{
 const s=op.projectSummary([cost,{...cost,id:'t',kind:'travel',amountPaise:2000,billablePaise:4000,payments:[]}], 'wedding','w',20000,5000);
 assert.equal(s.committedPaise,12000); assert.equal(s.paidPaise,3000); assert.equal(s.profitPaise,8000); assert.equal(s.unpaidClientPaise,15000); assert.equal(s.travelBillablePaise,4000);
});
test('salary allocations count once and paid allocation uses proportional integer paise',()=>{
 const s=op.projectSummary([{...cost,kind:'salary',parentType:undefined,parentId:undefined,allocations:[{parentType:'wedding',parentId:'w',amountPaise:4000}]}],'wedding','w',10000,0);
 assert.equal(s.committedPaise,4000); assert.equal(s.paidPaise,1200);
});
test('payment retry is idempotent, changed retry and overpayment fail',()=>{
 assert.deepEqual(op.addPayment(cost,{id:'p',amountPaise:3000}),cost.payments);
 assert.throws(()=>op.addPayment(cost,{id:'p',amountPaise:3001}));
 assert.throws(()=>op.addPayment(cost,{id:'new',amountPaise:7001}));
});
test('money and allocation validation reject fractional, negative and overallocated salaries',()=>{
 assert.equal(op.validateCost({...cost,personName:'Crew'}).amountPaise,10000);
 for(const amountPaise of [-1,1.5,Infinity]) assert.throws(()=>op.validateCost({...cost,amountPaise}));
 assert.throws(()=>op.validateCost({...cost,kind:'salary',personId:'u',period:'2026-10',allocations:[{parentType:'wedding',parentId:'w',amountPaise:10001}]}));
});
test('clock transitions reject duplicate in/out and preserve active shift',()=>{
 assert.throws(()=>op.clockTransition({clockedInAt:'x'},'in','now'));
 assert.throws(()=>op.clockTransition({},'out','now'));
 assert.deepEqual(op.clockTransition({},'in','now'),{clockedInAt:'now',clockedOutAt:null});
});
test('attendance is crew-only and self ownership is enforced',()=>{
 assert.equal(op.canAccessAttendance('photographer','u','u'),true);
 assert.equal(op.canAccessAttendance('customer','u','u'),false);
 assert.equal(op.canAccessAttendance('team_lead','u','v'),false);
});
test('zero optional amounts parse without allowing fractional paise or malformed money',()=>{
 assert.equal(op.parseOperationsRupees(''),0);
 assert.equal(op.parseOperationsRupees('0'),0);
 assert.equal(op.parseOperationsRupees('12.34'),1234);
 assert.equal(op.parseOperationsRupees('1.001'),null);
});
test('reusing a create reference requires identical obligation details',()=>{
 const c={...cost,description:'Fee',personName:'Crew',billablePaise:0,allocations:[]};
 assert.equal(op.sameCostRequest({...c,createdBy:'admin',payments:[{id:'p',amountPaise:100}]},c),true);
 assert.equal(op.sameCostRequest(c,{...c,amountPaise:10001}),false);
});
test('project salary paid paise stays exact at supported large values',()=>{
 const amountPaise=99999999999,paid=99999999998,allocated=99999999998;
 const s=op.projectSummary([{...cost,kind:'salary',amountPaise,payments:[{id:'p',amountPaise:paid}],allocations:[{parentType:'wedding',parentId:'w',amountPaise:allocated}]}],'wedding','w',0,0);
 assert.equal(s.paidPaise,Number(BigInt(paid)*BigInt(allocated)/BigInt(amountPaise)));
 assert.equal(s.cashBalancePaise,-s.paidPaise);
});
test('cost rejects unpaired project and foreign function references',()=>{
 assert.throws(()=>op.validateCost({...cost,kind:'expense',parentType:undefined}));
 assert.throws(()=>op.validateCost({...cost,kind:'expense',parentType:'booking',functionId:'f'}));
});
