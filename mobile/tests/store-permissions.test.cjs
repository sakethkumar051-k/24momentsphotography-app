const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// Exercise installed config plugins together: dependencies can silently add
// permissions back even when the source app config looks correct.
test('generated native config requests only the media/location access actually used', () => {
  const root = path.resolve(__dirname, '..');
  const cli = require.resolve('expo/bin/cli');
  const config = JSON.parse(execFileSync(process.execPath, [cli, 'config', '--type', 'introspect', '--json'], {
    cwd: root,
    env: { ...process.env, EXPO_NO_DOTENV: '1' },
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  }));
  const mods = config._internal.modResults;
  const info = mods.ios.infoPlist;
  assert.ok(info.NSLocationWhenInUseUsageDescription);
  assert.ok(info.NSPhotoLibraryAddUsageDescription);
  for (const key of ['NSLocationAlwaysUsageDescription', 'NSLocationAlwaysAndWhenInUseUsageDescription', 'NSPhotoLibraryUsageDescription', 'NSCameraUsageDescription', 'NSMicrophoneUsageDescription']) {
    assert.equal(info[key], undefined, `unexpected iOS ${key}`);
  }
  assert.ok(!info.UIBackgroundModes?.includes('location'));
  assert.ok(info.UIBackgroundModes?.includes('remote-notification'));
  const permissions = mods.android.manifest.manifest['uses-permission'].map(p => p.$);
  const active = permissions.filter(p => p['tools:node'] !== 'remove');
  for (const name of ['ACCESS_BACKGROUND_LOCATION', 'CAMERA', 'RECORD_AUDIO', 'READ_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_MEDIA_AUDIO', 'READ_MEDIA_VISUAL_USER_SELECTED', 'ACCESS_MEDIA_LOCATION', 'FOREGROUND_SERVICE_LOCATION', 'SYSTEM_ALERT_WINDOW']) {
    assert.ok(!active.some(p => p['android:name'] === `android.permission.${name}`), `unexpected Android ${name}`);
  }
  assert.ok(!active.some(p => p['android:name'] === 'com.google.android.gms.permission.AD_ID'));
  const legacy = active.find(p => p['android:name'] === 'android.permission.WRITE_EXTERNAL_STORAGE');
  assert.equal(legacy?.['android:maxSdkVersion'], '32');
});
