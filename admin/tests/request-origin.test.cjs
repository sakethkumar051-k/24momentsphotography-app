const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load() {
  const file = path.join(__dirname, '../lib/request-origin.ts');
  const source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const mod = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText)(mod, mod.exports);
  return mod.exports;
}

test('same-origin writes use the received Host when Next maps localhost to its bind address', () => {
  const { isSameRequestOrigin } = load();
  assert.equal(typeof isSameRequestOrigin, 'function');
  const request = (origin, host = 'localhost:3103') => ({
    headers: new Headers({ origin, host }),
    nextUrl: new URL('http://0.0.0.0:3103/api/admin/wedding-events'),
  });
  assert.equal(isSameRequestOrigin(request('http://localhost:3103')), true);
  assert.equal(isSameRequestOrigin(request('http://evil.test')), false);
  assert.equal(isSameRequestOrigin(request('https://localhost:3103')), false);
  assert.equal(isSameRequestOrigin(request('garbage')), false);
  assert.equal(isSameRequestOrigin({ headers: new Headers({ origin: 'https://studio.test' }), nextUrl: new URL('https://studio.test/api/admin/new-job') }), true);
});
