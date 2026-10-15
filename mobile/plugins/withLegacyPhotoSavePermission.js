const { withAndroidManifest } = require('@expo/config-plugins');

// expo-media-library checks WRITE_EXTERNAL_STORAGE through Android 12L.
// Modern Android saves through MediaStore without this legacy permission.
module.exports = function withLegacyPhotoSavePermission(config) {
  return withAndroidManifest(config, next => {
    const manifest = next.modResults.manifest;
    const name = 'android.permission.WRITE_EXTERNAL_STORAGE';
    manifest['uses-permission'] = (manifest['uses-permission'] || [])
      .filter(permission => permission.$['android:name'] !== name);
    manifest['uses-permission'].push({ $: {
      'android:name': name,
      'android:maxSdkVersion': '32',
      'tools:node': 'replace',
    } });
    return next;
  });
};
