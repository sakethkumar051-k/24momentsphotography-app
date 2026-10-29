const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadRoute() {
  const writes = [];
  let options;
  const compile = (file, resolve) => {
    const mod = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', code)(resolve, mod, mod.exports);
    return mod.exports;
  };
  const route = compile(path.resolve(__dirname, '../app/api/fn/saveStudioSettings/route.ts'), name => {
    if (name === '@/lib/api-fn') return { defineFn: (handler, config) => {
      options = config;
      return input => handler({ uid: 'admin-1' }, config.schema.parse(input));
    } };
    if (name === '@/lib/firebase-admin') return { adminDb: { collection: collection => ({
      doc: id => ({ set: async (data, config) => writes.push({ collection, id, data, config }) }),
    }) } };
    if (name === 'firebase-admin/firestore') return { FieldValue: { serverTimestamp: () => 'server-time' } };
    if (name === '@/lib/validators') return compile(path.resolve(__dirname, '../lib/validators.ts'), require);
    return require(name);
  });
  return { save: route.POST, writes, options };
}

const settings = { name: 'Test studio', phone: '', whatsapp: '', hours: '' };

test('saves a trimmed UPI ID as studio information through the admin-only settings route', async () => {
  const h = loadRoute();
  await h.save({ ...settings, upiId: ' studio.name@bank ' });
  assert.equal(h.options.requireRole, 'admin');
  assert.equal(h.writes[0].collection, 'settings');
  assert.equal(h.writes[0].id, 'studio');
  assert.equal(h.writes[0].data.upiId, 'studio.name@bank');
  assert.equal(h.writes[0].config.merge, true);
});

test('rejects URLs, whitespace and malformed UPI IDs without saving them', async () => {
  for (const upiId of ['upi://pay?pa=studio@bank', 'https://example.com', 'studio name@bank', 'studio@@bank', '@bank', 'studio@', 'x'.repeat(121) + '@bank']) {
    const h = loadRoute();
    await assert.rejects(async () => h.save({ ...settings, upiId }));
    assert.equal(h.writes.length, 0);
  }
});

test('older settings clients preserve the UPI ID while an explicit blank clears it', async () => {
  const h = loadRoute();
  await h.save(settings);
  assert.equal(Object.hasOwn(h.writes[0].data, 'upiId'), false);
  await h.save({ ...settings, upiId: '  ' });
  assert.equal(h.writes[1].data.upiId, '');
});
