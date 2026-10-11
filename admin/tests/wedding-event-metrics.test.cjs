const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../lib/wedding-event-metrics.ts'), 'utf8');
const mod = { exports: {} };
new Function('require', 'module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(require, mod, mod.exports);
const { coverageHours } = mod.exports;

test('unknown function times never show NaN or imply coverage', () => {
  assert.deepEqual(coverageHours([{ startTime: '', endTime: '' }, { startTime: '09:00', endTime: '' }]), { hours: 0, scheduledCount: 0 });
});
test('coverage includes valid functions that cross midnight', () => {
  assert.deepEqual(coverageHours([{ startTime: '20:30', endTime: '01:00' }, { startTime: '09:00', endTime: '10:30' }]), { hours: 6, scheduledCount: 2 });
});
