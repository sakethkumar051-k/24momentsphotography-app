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

test('native config rejects a Firebase plist registered to another bundle identifier', t => {
  const os = require('node:os');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-ios-config-'));
  const plist = path.join(folder, 'GoogleService-Info.plist');
  fs.writeFileSync(plist, '<?xml version="1.0"?><plist><dict><key>BUNDLE_ID</key><string>legacy.wrong.bundle</string></dict></plist>');
  const previous = process.env.GOOGLE_SERVICES_PLIST;
  process.env.GOOGLE_SERVICES_PLIST = plist;
  t.after(() => { if (previous === undefined) delete process.env.GOOGLE_SERVICES_PLIST; else process.env.GOOGLE_SERVICES_PLIST = previous; fs.rmSync(folder, { recursive: true, force: true }); });
  const config = require('../app.config.js');
  assert.throws(() => config(), /Firebase.*bundle|bundle.*Firebase/i);
});
