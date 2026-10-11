const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../lib/wedding-workflow.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const moduleObject = { exports: {} };
new Function('require', 'module', 'exports', compiled)(require, moduleObject, moduleObject.exports);
const { weddingWorkflow } = moduleObject.exports;
const wedding = { status: 'active', quotation: { status: 'accepted', totalAmount: 10000 }, advance: { status: 'paid' }, deliverables: { photos: true, videos: true } };
const event = { id: 'event1', status: 'scheduled', eventDate: { toDate: () => new Date('2027-01-01') }, location: 'Hyderabad', brideSide: { photographerIds: ['crew1'] }, groomSide: {}, photosDelivered: false, videosDelivered: false };
test('priced draft quotes lead to quote preparation, never collecting an advance', () => {
  const result = weddingWorkflow({ ...wedding, quotation: { status: 'draft', totalAmount: 10000 } }, [event]);
  assert.equal(result.next.tab, 'quotation');
});
test('unknown function data cannot be presented as an empty schedule', () => {
  const result = weddingWorkflow(wedding, undefined);
  assert.equal(result.functions.label, 'Not loaded');
  assert.equal(result.next.tab, 'events');
});
test('sent and declined quotations retain their commercial follow-up', () => {
  assert.equal(weddingWorkflow({ ...wedding, quotation: { status: 'sent' } }, [event]).next.tab, 'chat');
  assert.equal(weddingWorkflow({ ...wedding, quotation: { status: 'declined' } }, [event]).next.tab, 'quotation');
});
test('accepted quotes lead to advance only after functions exist', () => {
  assert.equal(weddingWorkflow({ ...wedding, advance: { status: 'requested' } }, [event]).next.tab, 'payments');
  assert.equal(weddingWorkflow(wedding, []).next.label, 'Add functions');
});
test('cancelled functions do not create missing-team work', () => {
  const result = weddingWorkflow(wedding, [{ ...event, status: 'cancelled', brideSide: {} }]);
  assert.equal(result.unassignedCount, 0);
  assert.equal(result.functionCount, 0);
});
test('shoot completion does not imply photo and video delivery', () => {
  const result = weddingWorkflow({ ...wedding, status: 'completed' }, [{ ...event, status: 'completed' }]);
  assert.equal(result.delivery.label, '0 of 1 ready');
  assert.equal(result.next.label, 'Review delivery');
});
test('delivery readiness follows included deliverables and crew includes videographers', () => {
  const result = weddingWorkflow({ ...wedding, deliverables: { videos: true, photos: false } }, [{ ...event, status: 'completed', brideSide: { videographerIds: ['crew2'] }, videosDelivered: true }]);
  assert.equal(result.unassignedCount, 0);
  assert.equal(result.delivery.label, '1 of 1 ready');
});
test('cancelled wedding does not suggest adding crew or receiving money', () => {
  assert.equal(weddingWorkflow({ ...wedding, status: 'cancelled' }, [event]).next.tab, 'chat');
});
