const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../app/api/fn/setWorkAssignmentStatus/route.ts'), 'utf8');
function setup({ caller = 'crew', role = 'photographer', status = 'pending', failNotify = false } = {}) {
  const records = new Map([['workAssignments/work', { assigneeUid: 'crew', status, title: 'Edit photos', assigneeName: 'Alex', completedAt: status === 'done' ? 'completed-before' : null }]]);
  let messages = 0;
  const collection = key => ({ doc: id => ({ key: `${key}/${id}`, get: async () => ({ exists: records.has(`${key}/${id}`), data: () => records.get(`${key}/${id}`) }), update: async data => records.set(`${key}/${id}`, { ...records.get(`${key}/${id}`), ...data }) }) });
  let queue = Promise.resolve();
  const db = { collection, runTransaction(fn) { const job = queue.then(async () => { const writes=[]; const tx={ get: async r => ({ exists: records.has(r.key), data:()=>records.get(r.key) }), update:(r,data)=>writes.push([r.key,data]) }; const result=await fn(tx); for (const [key,data] of writes) records.set(key,{...records.get(key),...data}); return result; }); queue=job.catch(()=>{}); return job; } };
  const imports={
    zod: require('zod'),
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'now' } },
    '@/lib/firebase-admin': { adminDb: db },
    '@/lib/api-fn': { FnError: class FnError extends Error { constructor(message, status) { super(message); this.status=status; } }, defineFn: (fn, options) => async data => { try { if (options.requireRole && !options.requireRole.includes(caller === 'owner' ? 'admin' : role)) return { status: 403, data: { error: 'Forbidden' } }; return { status:200, data: await fn({uid:caller,role:caller==='owner'?'admin':role},options.schema.parse(data)) }; } catch(err) { return {status:err.status??500,data:{error:err.message}}; } } },
    '@/lib/notifications': { notifyAllAdmins: async () => { messages++; if (failNotify) throw Error('notification unavailable'); } },
  };
  const mod={exports:{}};
  new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(name=>imports[name]||require(name),mod,mod.exports);
  return { post: mod.exports.POST, records, messages:()=>messages };
}
test('two Done taps preserve the first completion time and send one notice', async () => {
  const h=setup(); const data={assignmentId:'work',status:'done'};
  assert.deepEqual((await Promise.all([h.post(data),h.post(data)])).map(r=>r.status),[200,200]);
  assert.equal(h.messages(),1);
  assert.equal(h.records.get('workAssignments/work').completedAt,'now');
});
test('reopening completed assignment clears completion timestamp', async () => {
  const h=setup({status:'done'});
  assert.equal((await h.post({assignmentId:'work',status:'in_progress'})).status,200);
  assert.equal(h.records.get('workAssignments/work').completedAt,null);
});
test('unrelated crew cannot update work', async () => {
  const h=setup({caller:'stranger'});
  assert.equal((await h.post({assignmentId:'work',status:'done'})).status,403);
  assert.equal(h.records.get('workAssignments/work').status,'pending');
});
test('a demoted assignee cannot update work even with an old assignment', async () => {
  const h=setup({role:'customer'});
  assert.equal((await h.post({assignmentId:'work',status:'done'})).status,403);
  assert.equal(h.records.get('workAssignments/work').status,'pending');
});
test('a notification outage does not turn a saved completion into a retryable failure', async () => {
  const h=setup({failNotify:true});
  assert.equal((await h.post({assignmentId:'work',status:'done'})).status,200);
  assert.equal(h.records.get('workAssignments/work').status,'done');
});
