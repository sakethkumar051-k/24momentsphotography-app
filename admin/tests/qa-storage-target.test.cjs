const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../lib/emulator-target.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports);

test('a demo database seed cannot accidentally wipe a live storage bucket', () => {
  const guard = mod.exports.assertQaStorageTarget;
  assert.equal(typeof guard, 'function');
  assert.doesNotThrow(() => guard('demo-24moments-qa', '127.0.0.1:9199'));
  assert.throws(() => guard('demo-24moments-qa', undefined), /Storage emulator/i);
  assert.throws(() => guard('demo-24moments-qa', 'storage.googleapis.com:443'), /Storage emulator/i);
  assert.throws(() => guard('moments-app-621be', '127.0.0.1:9199'), /demo project/i);
});
