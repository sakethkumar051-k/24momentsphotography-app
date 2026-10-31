const fs = require('fs');
const path = require('path');
const appJson = require('./app.json');

function firstExistingFile(...candidates) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const abs = path.isAbsolute(candidate)
      ? candidate
      : path.join(__dirname, candidate);
    if (fs.existsSync(abs)) return abs;
  }
  return candidates.find(Boolean) || '';
}

/**
 * Injects env-backed Maps keys at prebuild time so Info.plist / AndroidManifest
 * never need a committed placeholder. Set EXPO_PUBLIC_GOOGLE_MAPS_API_KEY in
 * .env (dev) or EAS secrets (release).
 *
 * Native Firebase config files are gitignored. Local prebuild uses the paths
 * in app.json. EAS production should supply file secrets:
 *   eas env:create --environment production --name GOOGLE_SERVICES_JSON --type file --visibility secret --value ./google-services.json
 *   eas env:create --environment production --name GOOGLE_SERVICES_PLIST --type file --visibility secret --value ./GoogleService-Info.plist
 * The env var then contains the path EAS wrote the file to.
 *
 * EAS Update URL is `https://u.expo.dev/<projectId>`. After `eas login`,
 * run `npx eas-cli@latest init` and `npx eas-cli@latest update:configure`
 * from mobile/ so extra.eas.projectId is written. Do not invent a project id.
 * Builds without a project id still work; OTA will not until that id exists.
 */
module.exports = ({ config = appJson.expo } = {}) => {
  const mapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
  const expo = config;
  const projectId =
    process.env.EAS_PROJECT_ID || expo.extra?.eas?.projectId || '';
  const androidGoogleServices = firstExistingFile(
    process.env.GOOGLE_SERVICES_JSON,
    expo.android?.googleServicesFile,
    './google-services.json',
  );
  const iosGoogleServices = firstExistingFile(
    process.env.GOOGLE_SERVICES_PLIST,
    expo.ios?.googleServicesFile,
    './GoogleService-Info.plist',
  );
  if (iosGoogleServices && fs.existsSync(iosGoogleServices)) {
    const plist = fs.readFileSync(iosGoogleServices, 'utf8');
    const bundleId = plist.match(/<key>BUNDLE_ID<\/key>\s*<string>([^<]+)<\/string>/)?.[1];
    if (!bundleId || bundleId !== expo.ios?.bundleIdentifier) {
      throw new Error('Firebase iOS configuration must match the app bundle identifier. Fetch the registered GoogleService-Info.plist before building.');
    }
  }
  return {
      ...expo,
      runtimeVersion: expo.runtimeVersion || { policy: 'fingerprint' },
      updates: {
        ...(expo.updates || {}),
        enabled: true,
        checkAutomatically: 'NEVER',
        fallbackToCacheTimeout: 4000,
        ...(projectId ? { url: `https://u.expo.dev/${projectId}` } : {}),
      },
      extra: {
        ...expo.extra,
        eas: {
          ...(expo.extra?.eas || {}),
          ...(projectId ? { projectId } : {}),
        },
      },
      ios: {
        ...expo.ios,
        googleServicesFile: iosGoogleServices,
        config: {
          ...(expo.ios.config || {}),
          googleMapsApiKey: mapsKey,
        },
      },
      android: {
        ...expo.android,
        googleServicesFile: androidGoogleServices,
        config: {
          ...(expo.android.config || {}),
          googleMaps: { apiKey: mapsKey },
        },
      },
  };
};
