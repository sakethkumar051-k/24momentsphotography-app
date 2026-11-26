const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { z } = require('zod');

function loadApiFn() {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../lib/api-fn.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function('require', 'module', 'exports', code)(name => {
    if (name === 'next/server') return { NextResponse: { json: (data, init = {}) => ({ data, status: init.status ?? 200 }) } };
    if (name === 'next/headers') return { headers: async () => new Map(), cookies: async () => ({ get: () => undefined }) };
    if (name === './firebase-admin') return { adminAuth: {}, adminDb: {} };
    return require(name);
  }, mod, mod.exports);
  return mod.exports;
}

const request = body => ({ json: async () => body });

test('a schema refine message reaches the owner instead of a generic "Invalid input"', async () => {
  const { defineFn } = loadApiFn();
  const schema = z.object({ upiId: z.string().refine(v => v.includes('@'), { message: 'Enter a UPI ID such as studio@bank, without a payment link' }) });
  const route = defineFn(async () => ({ success: true }), { schema, public: true });
  const response = await route(request({ upiId: 'https://pay.me/x' }));
  assert.equal(response.status, 400);
  assert.equal(response.data.error, 'Enter a UPI ID such as studio@bank, without a payment link');
});

test('built-in zod messages keep the plain fallback', async () => {
  const { defineFn } = loadApiFn();
  const route = defineFn(async () => ({ success: true }), { schema: z.object({ n: z.number() }), public: true });
  const response = await route(request({ n: 'x' }));
  assert.equal(response.status, 400);
  assert.equal(response.data.error, 'Invalid input');
});
