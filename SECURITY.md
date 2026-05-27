# Security & Pre-Launch Checklist

This document captures the **security-critical actions only the project owner can perform** before submitting to the App Store / Play Store. Everything in code is already done; the items below need credentials, keystores, or production accounts that must not live in the repo.

---

## 🔒 1. Rotate Firebase API keys (P0)

**Status:** Live keys may be in `.env` files committed to git history.

**Action:**

1. Open Firebase Console → Project Settings → General → Your apps → **rotate** the Web API key, iOS API key, and Android API key.
2. Update `.env` files locally (never commit them again).
3. Confirm `.env*` is listed in every relevant `.gitignore`:
   ```
   .env
   .env.local
   .env.production
   .env.*.local
   ```
4. Rewrite git history if old keys are still in commit logs:
   ```bash
   git filter-repo --path .env --invert-paths
   ```
   (or use BFG Repo Cleaner). Force-push to a clean remote.
5. In `mobile/lib/firebase.ts` and `admin/lib/firebase-client.ts`, ensure the only thing committed is `process.env.NEXT_PUBLIC_FIREBASE_*` references.
6. For **server-side** Firebase Admin SDK credentials (the JSON key file): never commit. Store as an environment variable on Vercel / Cloud Run / your host. Rotate via IAM if the previous service account JSON was ever committed.

---

## 🔑 2. Generate the Android release keystore (P0)

**Status:** `mobile/android/app/build.gradle` line 115 currently uses `signingConfigs.debug` for release builds. Play Store will reject this.

**Action:**

```bash
cd mobile/android/app
keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore team24moments-release.keystore \
  -alias team24moments \
  -keyalg RSA -keysize 2048 -validity 10000
```

You'll be prompted for:
- A keystore password (save in a password manager — losing this means you can never update the app on Play Store)
- Your name, organization, location

Then add to `mobile/android/gradle.properties` (which is gitignored at `mobile/android/gradle.properties.local`):

```properties
TEAM24_UPLOAD_STORE_FILE=team24moments-release.keystore
TEAM24_UPLOAD_KEY_ALIAS=team24moments
TEAM24_UPLOAD_STORE_PASSWORD=<your-keystore-password>
TEAM24_UPLOAD_KEY_PASSWORD=<your-key-password>
```

Update `mobile/android/app/build.gradle`:

```gradle
signingConfigs {
    debug { /* unchanged */ }
    release {
        if (project.hasProperty('TEAM24_UPLOAD_STORE_FILE')) {
            storeFile file(TEAM24_UPLOAD_STORE_FILE)
            storePassword TEAM24_UPLOAD_STORE_PASSWORD
            keyAlias TEAM24_UPLOAD_KEY_ALIAS
            keyPassword TEAM24_UPLOAD_KEY_PASSWORD
        }
    }
}
buildTypes {
    release {
        signingConfig signingConfigs.release  // ← was signingConfigs.debug
        // ...
    }
}
```

Back the keystore up in **two** secure locations (e.g. password manager + offline drive). Loss = permanent inability to ship app updates.

---

## 🗺️ 3. Replace placeholder Google Maps API key (P0)

**Status:** `mobile/ios/Team24Moments/Info.plist:44` contains the literal string `YOUR_IOS_GOOGLE_MAPS_API_KEY`.

**Action:**

1. Google Cloud Console → enable "Maps SDK for iOS" + "Maps SDK for Android".
2. Create two API keys, restricted by:
   - **iOS key**: Application restriction → iOS apps → bundle ID `com.team24moments`
   - **Android key**: Application restriction → Android apps → package name `com.team24moments` + the SHA-1 of your release keystore (run `keytool -list -keystore team24moments-release.keystore`).
3. Replace `YOUR_IOS_GOOGLE_MAPS_API_KEY` in `Info.plist` with the iOS key.
4. Add the Android key to `mobile/android/app/src/main/AndroidManifest.xml`:
   ```xml
   <meta-data
       android:name="com.google.android.geo.API_KEY"
       android:value="<ANDROID_KEY_HERE>" />
   ```
5. Set per-key billing alerts in Google Cloud to avoid surprise charges.

---

## 📱 4. App Store Connect / Play Console setup (P0)

### Apple App Store
- Create the app record in App Store Connect with bundle ID `com.team24moments`.
- App Privacy Details questionnaire — declare:
  - **Contact info**: Name, Email, Phone
  - **User content**: Photos, Videos (uploaded for delivery)
  - **Identifiers**: Device ID (Firebase Analytics)
  - **Usage data**: Product interaction
  - **Diagnostics**: Crash data
- App Privacy Policy URL — required.
- Sign-in with Apple — **required** if any social login present (currently email/password only, so optional, but **becomes mandatory** the moment you add Google Sign-In).
- Account deletion — already implemented in `mobile/app/(customer)/profile.tsx` ✓

### Google Play
- Data Safety form — same disclosures as Apple.
- Privacy Policy URL — required.
- Target API level — already 35 via Expo SDK 54 ✓
- App content rating questionnaire.

---

## 🌐 5. Privacy Policy + Terms of Service (P0)

Both stores require public URLs. Hosted at:

- `https://team24moments.com/privacy`
- `https://team24moments.com/terms`

Reference these in:
- `mobile/app/(customer)/profile.tsx` (Privacy + Terms rows)
- App Store Connect privacy field
- Play Console listing

---

## 🚨 6. Crash reporting (P1)

Firebase Crashlytics is already a dependency but not initialized. Wire it up:

```ts
// mobile/app/_layout.tsx (top of RootLayout)
import crashlytics from '@react-native-firebase/crashlytics';
crashlytics().setCrashlyticsCollectionEnabled(true);
```

Build a release IPA → confirm a deliberate crash shows up in the Firebase console.

---

## 🔐 7. Production environment URL

**Status:** `mobile/.env` may contain an ngrok dev URL.

**Action:** Replace with your production admin host (e.g. `https://admin.team24moments.com`) before each release build. If using EAS, set this in `eas.json` → `production` profile → `env`.

---

## ✅ Deployment runbook

In order, before each release:

1. `git pull && npm ci` in both `mobile/` and `admin/`.
2. Run `./scripts/preflight.sh` (see below) — fails the build if type-check, lint, or critical tests fail.
3. Bump `mobile/app.json` `version` and `ios.buildNumber` / `android.versionCode`.
4. Build production:
   - iOS: `eas build --platform ios --profile production`
   - Android: `eas build --platform android --profile production`
5. Upload to TestFlight / Internal Testing.
6. Smoke-test against production Firestore rules + payment gateway (use a real payment of ₹1).
7. Submit for review.
