const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return files(full);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [full] : [];
  });
}

// Firestore / native errors carry rule line numbers and codes ("evaluation
// error ... Property photosDelivered is undefined"). Screens must pass every
// caught error through userErrorMessage instead of showing `.message`.
test('no screen shows a caught error message to people directly', () => {
  const offenders = [];
  for (const file of ['app', 'components', 'hooks', 'lib'].flatMap(dir => files(path.join(root, dir)))) {
    if (file.endsWith(path.join('lib', 'callFn.ts'))) continue;
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      if (/\b(err|error|e)\??\.message\b/.test(line) && !/log\.|userErrorMessage|issue\.message/.test(line)) {
        offenders.push(`${path.relative(root, file)}:${index + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});
