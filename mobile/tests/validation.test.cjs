const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.resolve(__dirname, '../lib/validators.ts'), 'utf8');
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', output)(mod, mod.exports);
const { isValidOptionalTimeRange, parseYmdToMillis, bookingDateTime } = mod.exports;

const serviceSource = fs.readFileSync(path.resolve(__dirname, '../lib/serviceTypeLabel.ts'), 'utf8');
const serviceOutput = ts.transpileModule(serviceSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const serviceMod = { exports: {} };
new Function('module', 'exports', serviceOutput)(serviceMod, serviceMod.exports);

test('legacy booking services always have readable names', () => {
  const label = serviceMod.exports.serviceTypeLabel;
  assert.equal(label('portrait'), 'Portrait Session');
  assert.equal(label('baby_shoot'), 'Baby Shoot');
  assert.equal(label('pre_wedding'), 'Pre Wedding');
  assert.equal(label(''), 'Photography Session');
});

test('booking date and time combine in local time and reject past appointments', () => {
  const now = new Date(2026, 9, 13, 12, 37);
  assert.equal(bookingDateTime(new Date(2026, 9, 13), new Date(2026, 9, 13, 0, 34), now), null);
  assert.equal(bookingDateTime(new Date(2026, 9, 13), new Date(2026, 9, 13, 12, 37), now), null);
  const future = bookingDateTime(new Date(2026, 9, 14), new Date(2026, 9, 13, 9, 15), now);
  assert.equal(future?.getDate(), 14);
  assert.equal(future?.getHours(), 9);
  assert.equal(future?.getMinutes(), 15);
});

test('wedding inquiry allows unknown event times but rejects incomplete or invalid pairs', () => {
  assert.equal(isValidOptionalTimeRange('', ''), true);
  assert.equal(isValidOptionalTimeRange('14:00', '22:00'), true);
  assert.equal(isValidOptionalTimeRange('14:00', ''), false);
  assert.equal(isValidOptionalTimeRange('', '22:00'), false);
  assert.equal(isValidOptionalTimeRange('25:00', '26:00'), false);
});

test('assignment date parser rejects calendar rollover and accepts leap days', () => {
  assert.equal(parseYmdToMillis('2026-02-31'), null);
  assert.equal(parseYmdToMillis('2025-02-29'), null);
  const leapDay = parseYmdToMillis('2024-02-29');
  assert.ok(leapDay);
  const date = new Date(leapDay);
  assert.equal(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`, '2024-02-29');
});
