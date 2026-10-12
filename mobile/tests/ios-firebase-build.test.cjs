const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('iOS Firebase pods use static frameworks instead of global modular headers', () => {
  const root = path.join(__dirname, '..');
  const config = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const buildProperties = config.expo.plugins.find((plugin) =>
    Array.isArray(plugin) && plugin[0] === 'expo-build-properties',
  );
  assert.equal(buildProperties?.[1]?.ios?.useFrameworks, 'static');
  assert.equal(config.expo.plugins.includes('./plugins/withFirebaseModularHeaders'), false);
  assert.equal(config.expo.plugins.includes('./plugins/withFirebaseStaticFrameworks'), true);
});
