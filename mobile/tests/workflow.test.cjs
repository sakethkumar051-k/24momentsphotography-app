const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const file = require('node:path').resolve(__dirname, '../lib/workflow.ts');
function load() {
  if (!fs.existsSync(file)) return {};
  const mod = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(mod, mod.exports);
  return mod.exports;
}
const workflow = load();
const stamp = (date) => ({ toDate: () => new Date(date) });
test('active daily work excludes completed items and keeps undated work visible last', () => {
  assert.equal(typeof workflow.groupAssignments, 'function');
  const groups = workflow.groupAssignments([
    { id: 'done', status: 'done', workDate: stamp('2026-10-12T12:00:00') },
    { id: 'later', status: 'pending', workDate: stamp('2026-10-13T12:00:00') },
    { id: 'unknown', status: 'blocked' },
    { id: 'first', status: 'in_progress', workDate: stamp('2026-10-11T12:00:00') },
  ], 'active');
  assert.deepEqual(groups.map(([day, items]) => [day, items.map(a => a.id)]), [
    ['2026-10-11', ['first']], ['2026-10-13', ['later']], ['Undated', ['unknown']],
  ]);
});
test('completed work remains reachable with most recent day first', () => {
  assert.equal(typeof workflow.groupAssignments, 'function');
  assert.deepEqual(workflow.groupAssignments([
    { id: 'old', status: 'done', workDate: stamp('2026-10-01T12:00:00') },
    { id: 'new', status: 'done', workDate: stamp('2026-10-11T12:00:00') },
    { id: 'active', status: 'pending' },
  ], 'completed').flatMap(([, items]) => items.map(a => a.id)), ['new', 'old']);
});
test('next action explains blocked and completed states without hiding logging', () => {
  assert.equal(typeof workflow.assignmentNextStep, 'function');
  assert.match(workflow.assignmentNextStep('blocked'), /resume/i);
  assert.match(workflow.assignmentNextStep('done'), /log/i);
  assert.match(workflow.assignmentNextStep('pending'), /start/i);
});
test('hours reject partial numbers and enforce the supported range', () => {
  assert.equal(typeof workflow.parseWorkHours, 'function');
  for (const bad of ['4abc', '1e1', '', 'Infinity', '0.4', '24.1']) assert.equal(workflow.parseWorkHours(bad), null);
  assert.equal(workflow.parseWorkHours(' 4.5 '), 4.5);
  assert.equal(workflow.parseWorkHours('24'), 24);
});
