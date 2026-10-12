const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.resolve(__dirname, '../lib/emulator-target.ts');
function load() {
  const mod = { exports: {} };
  const source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  new Function('module', 'exports', ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText)(mod, mod.exports);
  return mod.exports;
}

test('emulator routing requires an explicit demo project and local host', () => {
  const { emulatorHost } = load();
  assert.equal(typeof emulatorHost, 'function');
  assert.equal(emulatorHost('demo-24moments-qa', '127.0.0.1'), '127.0.0.1');
  assert.equal(emulatorHost('demo-24moments-qa', undefined), null);
  assert.throws(() => emulatorHost('moments-app-621be', '127.0.0.1'), /demo project/i);
  assert.throws(() => emulatorHost('demo-24moments-qa', 'example.com'), /local host/i);
});
