const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const constants = {};
new Function('exports', ts.transpileModule(fs.readFileSync(require.resolve('../constants/index.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(constants);
test('customer and crew money keeps exact paise without adding decimals to whole rupees', () => {
  assert.equal(constants.formatPrice(500025), '₹5,000.25');
  assert.equal(constants.formatPrice(500000), '₹5,000');
  assert.equal(constants.formatPrice(null), '—');
});
