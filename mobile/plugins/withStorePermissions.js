const { withInfoPlist } = require('@expo/config-plugins');

// Keep regenerated and existing native projects aligned with actual use:
// foreground crew location and add-only photo saving. No camera or background GPS.
module.exports = function withStorePermissions(config) {
  return withInfoPlist(config, next => {
    const info = next.modResults;
    for (const key of [
      'NSCameraUsageDescription',
      'NSMicrophoneUsageDescription',
      'NSPhotoLibraryUsageDescription',
      'NSLocationAlwaysUsageDescription',
      'NSLocationAlwaysAndWhenInUseUsageDescription',
    ]) delete info[key];
    if (Array.isArray(info.UIBackgroundModes)) {
      info.UIBackgroundModes = info.UIBackgroundModes.filter(mode => mode !== 'location');
    }
    return next;
  });
};
