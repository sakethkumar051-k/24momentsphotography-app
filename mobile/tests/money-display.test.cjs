const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../constants/index.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(mod, mod.exports);

test('a settled zero balance is shown as zero while an unknown amount stays distinct', () => {
  assert.equal(mod.exports.formatPrice(0), '₹0');
  assert.equal(mod.exports.formatPrice(null), '—');
  assert.equal(mod.exports.formatPrice(10000), '₹100');
});
