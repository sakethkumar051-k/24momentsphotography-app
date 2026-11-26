const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../lib/new-job.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const moduleObject = { exports: {} };
new Function('require', 'module', 'exports', compiled)(require, moduleObject, moduleObject.exports);
const { newJobSchema, jobDefaults } = moduleObject.exports;
const valid = { requestId: '8d0d7f16-7a9a-4b53-95db-a5bf09e6ed31', kind: 'booking', customerName: 'Test Customer', customerPhone: '9876543210', serviceType: 'portrait', date: '2026-10-15', location: 'Test studio, Hyderabad', notes: '' };
test('accepts local and +91 phone numbers', () => {
  assert.equal(newJobSchema.safeParse(valid).success, true);
  assert.equal(newJobSchema.safeParse({ ...valid, customerPhone: '+919876543210' }).success, true);
});
test('rejects missing customer, malformed phone, invalid service and excessive notes', () => {
  for (const patch of [{ customerName: '' }, { customerPhone: '123' }, { serviceType: 'unsupported' }, { notes: 'x'.repeat(2001) }]) assert.equal(newJobSchema.safeParse({ ...valid, ...patch }).success, false);
});
test('rejects path injection in existing customer ids', () => {
  assert.equal(newJobSchema.safeParse({ ...valid, customerId: '../users/admin' }).success, false);
});
test('rejects impossible calendar dates, accepts leap days', () => {
  for (const date of ['2026-02-30', '2026-02-29', '2026-13-01', '2026-00-10']) assert.equal(newJobSchema.safeParse({ ...valid, date }).success, false, date);
  assert.equal(newJobSchema.safeParse({ ...valid, date: '2028-02-29' }).success, true);
});
test('requires a stable valid request id for duplicate protection', () => {
  assert.equal(newJobSchema.safeParse({ ...valid, requestId: '' }).success, false);
});
test('weddings require both names', () => {
  assert.equal(newJobSchema.safeParse({ ...valid, kind: 'wedding' }).success, false);
  assert.equal(newJobSchema.safeParse({ ...valid, kind: 'wedding', brideName: 'Bride', groomName: 'Groom' }).success, true);
});
test('new bookings cannot accidentally imply payment or an accepted quotation', () => {
  const job = jobDefaults(newJobSchema.parse(valid));
  assert.equal(job.status, 'confirmed');
  assert.equal(job.price, null);
  assert.equal(job.paymentStatus, 'unpaid');
  assert.equal(job.quotation.status, 'draft');
  assert.equal(job.quotation.totalAmount, null);
  assert.equal(job.advance.status, 'not_requested');
  assert.equal(job.advance.paidAmount, null);
  assert.equal(job.assignedPhotographerId, null);
  assert.equal(job.deliveryStatus, 'pending');
});
test('new wedding defaults preserve the inquiry workflow', () => {
  const job = jobDefaults(newJobSchema.parse({ ...valid, kind: 'wedding', brideName: 'Bride', groomName: 'Groom' }));
  assert.equal(job.status, 'inquiry');
  assert.equal(job.primaryLocation, valid.location);
  assert.equal(job.quotation.status, 'draft');
  assert.equal(job.advance.status, 'not_requested');
  assert.equal(job.paidInstallmentsCount, 0);
});
test('new shoot types persist quantities without prices',()=>{for(const serviceType of ['birthday_pre_shoot','birthday_shoot','cradle_shoot']) {const p=newJobSchema.safeParse({...valid,serviceType,serviceRequirements:{photography:2}});assert.equal(p.success,true);assert.deepEqual(jobDefaults(p.data).serviceRequirements,{photography:2});assert.equal(jobDefaults(p.data).price,null);}});

test('new Other shoots require a meaningful custom name', () => {
  assert.equal(newJobSchema.safeParse({...valid, serviceType:'other'}).success, false);
  const parsed = newJobSchema.parse({...valid, serviceType:'other', customLabel:'  Housewarming  '});
  assert.equal(jobDefaults(parsed).customLabel, 'Housewarming');
});
