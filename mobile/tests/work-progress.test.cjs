const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function transpile(file, requireStub) {
  const mod = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function('require', 'module', 'exports', source)(requireStub, mod, mod.exports);
  return mod.exports;
}

function load({ fail = false } = {}) {
  const calls = [];
  const types = transpile(path.resolve(__dirname, '../types/index.ts'), id => id === 'firebase/firestore' ? { Timestamp: class {} } : {});
  const file = path.resolve(__dirname, '../lib/work-progress.ts');
  if (!fs.existsSync(file)) return { api: {}, calls };
  const api = transpile(file, id => {
    if (id === './callFn') return { callFn: async (name, input) => { calls.push([name, input]); if (fail) throw new Error('offline'); return { success: true }; } };
    if (id === './log') return { log: { warn() {}, info() {} } };
    if (id === '../types') return types;
    throw new Error('unexpected import ' + id);
  });
  return { api, calls };
}

test('completing work moves a timeline stuck at "Shoot in progress" to "Shoot complete"', async () => {
  const { api, calls } = load();
  assert.equal(typeof api.advanceProgressAfterWork, 'function');
  const stage = await api.advanceProgressAfterWork({ kind: 'weddingEvent', weddingId: 'w', eventId: 'e' }, 'shoot_in_progress', 'complete', 'in_progress');
  assert.equal(stage, 'shoot_complete');
  assert.deepEqual(calls, [['setProgressStage', { target: 'weddingEvent', weddingId: 'w', eventId: 'e', stage: 'shoot_complete' }]]);
});

test('booking jobs sync too, and an event with no timeline yet gets one', async () => {
  const { api, calls } = load();
  await api.advanceProgressAfterWork({ kind: 'booking', bookingId: 'b' }, undefined, 'complete', 'in_progress');
  await api.advanceProgressAfterWork({ kind: 'booking', bookingId: 'b' }, 'preparing', 'start', 'confirmed');
  assert.deepEqual(calls, [
    ['setProgressStage', { target: 'booking', bookingId: 'b', stage: 'shoot_complete' }],
    ['setProgressStage', { target: 'booking', bookingId: 'b', stage: 'shoot_in_progress' }],
  ]);
});

test('the timeline never moves backwards or reopens delivered work', async () => {
  const { api, calls } = load();
  assert.equal(api.stageAfterWork('data_copied', 'complete', 'completed'), null);
  assert.equal(api.stageAfterWork('shoot_complete', 'complete', 'completed'), null);
  assert.equal(api.stageAfterWork('shoot_in_progress', 'start', 'in_progress'), null);
  assert.equal(api.stageAfterWork('on_site', 'start', 'team_assigned'), 'shoot_in_progress');
  assert.equal(api.stageAfterWork('preparing', 'complete', 'delivered'), null);
  assert.equal(await api.advanceProgressAfterWork({ kind: 'booking', bookingId: 'b' }, 'editing', 'complete', 'completed'), null);
  assert.equal(calls.length, 0);
});

test('a failed stage sync never fails the saved work', async () => {
  const { api, calls } = load({ fail: true });
  assert.equal(await api.advanceProgressAfterWork({ kind: 'weddingEvent', weddingId: 'w', eventId: 'e' }, 'shoot_in_progress', 'complete', 'in_progress'), null);
  assert.equal(calls.length, 1);
});

test('both crew job screens sync the timeline after starting and completing work', () => {
  for (const screen of ['../app/(photographer)/job/[id].tsx', '../app/(photographer)/wedding-event/[weddingId]/[eventId]/index.tsx']) {
    const source = fs.readFileSync(path.resolve(__dirname, screen), 'utf8');
    assert.match(source, /advanceProgressAfterWork\([^)]*'start'/, screen);
    assert.match(source, /advanceProgressAfterWork\([^)]*'complete'/, screen);
  }
});
