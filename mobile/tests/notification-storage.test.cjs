const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const file = path.resolve(__dirname, '../lib/notification-storage.ts');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '', {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(mod, mod.exports);

test('notifications cached for one account cannot be read under another account', () => {
  const key = mod.exports.notificationStorageKey;
  assert.equal(typeof key, 'function');
  const storage = new Map([[key('notifications', 'customer1'), ['Private booking update']]]);
  assert.equal(storage.get(key('notifications', 'customer2')), undefined);
  assert.deepEqual(storage.get(key('notifications', 'customer1')), ['Private booking update']);
  assert.notEqual(key('flags', 'customer1'), key('notifications', 'customer1'));
  assert.throws(() => key('notifications', null), /signed-in/i);
});
