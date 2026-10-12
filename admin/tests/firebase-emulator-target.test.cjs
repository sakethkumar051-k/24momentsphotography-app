const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

test('browser Firebase emulator routing is limited to local demo projects', () => {
  const file = path.resolve(__dirname, '../lib/emulator-target.ts');
  const source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const mod = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText)(mod, mod.exports);
  const { emulatorHost } = mod.exports;
  assert.equal(typeof emulatorHost, 'function');
  assert.equal(emulatorHost('demo-24moments-qa', 'localhost'), 'localhost');
  assert.equal(emulatorHost('demo-24moments-qa', undefined), null);
  assert.throws(() => emulatorHost('moments-app-621be', 'localhost'), /demo project/i);
  assert.throws(() => emulatorHost('demo-24moments-qa', 'remote.example'), /local host/i);
});

test('QA seeding requires both Auth and Firestore emulators', () => {
  const file = path.resolve(__dirname, '../lib/emulator-target.ts');
  const mod = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText)(mod, mod.exports);
  const { assertQaSeedTarget } = mod.exports;
  assert.equal(typeof assertQaSeedTarget, 'function');
  assert.doesNotThrow(() => assertQaSeedTarget('demo-24moments-qa', '127.0.0.1:9099', '127.0.0.1:8080'));
  assert.throws(() => assertQaSeedTarget('demo-24moments-qa', undefined, '127.0.0.1:8080'), /Auth emulator/i);
  assert.throws(() => assertQaSeedTarget('demo-24moments-qa', '127.0.0.1:9099', undefined), /Firestore emulator/i);
  assert.throws(() => assertQaSeedTarget('moments-app-621be', '127.0.0.1:9099', '127.0.0.1:8080'), /demo project/i);
});
