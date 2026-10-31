# Store release readiness — 29 October 2026

Status: mobile release configuration and submission materials prepared. **This is not a store approval or a completed production submission.** Final signed store binaries, console ownership fields, live privacy/deletion verification and real-device acceptance remain release gates.

## Changes delivered

- Replaced the 500 px transparent native icon source with an opaque 1024 px packaged copy of the exact existing brand. `mobile/scripts/prepare-store-icon.cjs` uses Expo's own image pipeline and a dark background. `mobile/assets/store-icon.png` was inspected visually; it preserves the gold/white logo. Existing `assets/icon.png` and `adaptive-icon.png` were blank legacy assets and are not selected by the config.
- Disabled always/background location, foreground location service, broad media reads, camera, microphone, media-location access and advertising ID in store config. The final Info.plist cleanup plugin also removes stale purpose strings from existing generated projects. Location remains foreground-only for assigned crew work; library access remains add-only for saving deliveries.
- Added privacy/terms links on login and registration so users can read them before creating an account.
- Removed obsolete payment-success deep-link routing. Expo Router's `team24moments` scheme and notification routing remain intact. No payment gateway or billing integration was added. Studio UPI details are plain text.
- Set production EAS distribution to `store`, environment to `production`, and iOS image to `sdk-54`. Preview iOS also uses that SDK-compatible alias. Store Android builds produce an AAB; preview builds produce an internal APK. Updated Firebase file-environment setup comments.
- Switched runtime version to Expo fingerprint policy, isolating OTA updates when native dependencies or configuration change. Public app version remains 1.0.0. Previous appVersion-runtime previews intentionally cannot receive these new incompatible updates.
- Added a generated-native-permissions regression test and an APK inspector for target SDK, release flags, sensitive permissions and 16 KB native binary alignment.

## Verified evidence

| Check | Result / scope |
|---|---|
| Expo doctor | `npx expo-doctor`, 17/17 passed, 29 October 2026 |
| TypeScript | `cd mobile && npx tsc --noEmit`, exit 0 after this change |
| Native plugin pipeline | `node --test tests/store-permissions.test.cjs`, passed; evaluates all installed Expo config plugins |
| Existing Firebase iOS config test | `node --test tests/ios-firebase-build.test.cjs`, passed |
| Effective iOS purpose strings | Only `NSLocationWhenInUseUsageDescription` and `NSPhotoLibraryAddUsageDescription`; background modes contain only `remote-notification` |
| Effective Android source manifest | Coarse/fine location, internet, notification/boot/vibration and write-storage capped at API 32; broad reads/background/camera/mic/ad ID are merge removals. SDK manifests add normal network, wake-lock, FCM and launcher-badge permissions in the final APK. |
| EAS runtime fingerprint | `eas fingerprint:generate --build-profile production --platform android --json --non-interactive`, exit 0. Local installed SDK 54 fingerprint generator also succeeded. Fingerprints change with native inputs; do not hardcode the audit-time hash as a runtime. |
| EAS iOS signing metadata | Read-only project query returned zero iOS app credential records; no key/certificate material was requested. |
| Native icon | 1024×1024 PNG, no alpha channel; exact original branding with Expo deterministic packaging |
| Previous EAS APK | Build `a39748eb-e16a-4786-8db4-332f7e563052` FINISHED at `2026-10-29T11:59:30.343Z`; preview/internal, version 1.0.0 code 13, commit `dff36dd8724a37a6dca68136d39ffe9f7a8482ec` |
| Previous APK binary | Package `com.team24moments.app`, min SDK 24, target SDK 36, non-debuggable. 100 native libraries, 50 are 64-bit; every 64-bit ELF LOAD segment aligned to ≥ 16384 bytes; every stored 64-bit library ZIP payload aligned to 16384 bytes. No forbidden sensitive permissions found. |
| Previous APK identity | SHA256 `6a9ba6fdd12a66a884c03c75544efb52480c624b8764cd7f1f1364393bc21694`, 102887716 bytes. Internal QA artifact predates these fixes. |
| EAS Gradle logs | compile SDK 36, target SDK 36, build tools 36.0.0, NDK 27.1.12297006; `BUILD SUCCESSFUL in 13m 49s` |
| Local Apple tools | Xcode 26.4 / build 17E192 available; no signed iOS archive or successful device launch was produced by this subtask |
| Public URLs | HTTPS GET200 for `/privacy`, `/terms`, `/delete-account` and the portfolio origin. Delete page renders a sign-in form. This is reachability only, not successful deletion. |

The source introspection is not the same as a merged compiled manifest. The previous APK gives stronger binary evidence, but **a fresh AAB and iOS archive must be checked again** because native icon/permission/build configuration has changed. No existing signedURL query, token, password, signing key or private EAS log URL is included in this report.

## Current requirements checked against primary sources

- Apple requires Xcode 26 or later with the iOS 26 SDK for uploads since 28 April 2026; uploaded apps must target at least iOS 13 since 9 September 2026. Expo SDK 54 supports the compatible Xcode 26 toolchain and uses an iOS 15.1 minimum by default. Use the SDK-specific EAS image; avoid blindly selecting `latest`, which currently follows Xcode 27 and has scene-lifecycle implications for older SDKs. [Apple upload requirements](https://developer.apple.com/news/upcoming-requirements/), [Expo SDK 54 changelog](https://expo.dev/changelog/sdk-54), [Expo build images](https://docs.expo.dev/build-reference/infrastructure/).
- New Play apps and updates require Android 16 / API 36 from 31 August 2026. The inspected APK actually targets 36. [Google Play target API requirements](https://support.google.com/googleplay/android-developer/answer/11926878).
- Current Android guidance requires 16 KB support on 64-bit devices for API 35+ and lists 1 February 2027 as the enforcement deadline for noncompliant updates. Earlier 2025 announcements give older deadlines. Prefer the current compatibility page and actual console status. Binary alignment passed on the previous APK; still test a 16 KB device and the final Play-generated split APKs. [Android 16KB guidance](https://developer.android.com/guide/practices/page-sizes).
- Account creation requires deletion initiation in-app and a direct supported completion flow. Play additionally requires the external deletion resource in Data safety. Retention must be justified and disclosed. [Apple deletion guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [Play deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111).
- If the studio uses a personal Play developer account created after 13 November 2023, production access requires at least 12 opted-in closed testers for 14 continuous days, followed by a production-access application. Account type/age is not available from the repository. [Google testing requirement](https://support.google.com/googleplay/android-developer/answer/14151465).

## Submission package

- `docs/store/en-IN/metadata.json`: proposed app name, subtitle, short/full description, keywords, release notes and verified legal URL targets. Length limits checked: name 13/30; subtitle 23/30; short description 71/80; keywords 68/100; description 1131/4000. This is a neutral worksheet, not an EAS Metadata schema or an upload command.
- `docs/store/reviewer-instructions.md`: customer/crew test routes and private account requirements. No passwords committed.
- `docs/store/privacy-data-inventory.md`: actual SDK/data inventory and declaration/retention questions. No speculative “no data collected” declaration.
- `mobile/scripts/verify-android-release.py`: offline inspection of a compiled APK. Usage: `python3 mobile/scripts/verify-android-release.py /absolute/path/release.apk --output /tmp/release-audit.json`. For AABs, generate representative APKs using Google's bundletool and inspect them; also inspect the Play App Bundle Explorer report. It does not replace device runs or analyze the AAB directly.

## Remaining release gates

1. **Owner/store accounts:** read-only EAS metadata query found no iOS app credential records on this Expo project; no distribution certificate, provisioning profile, APNs key or submission API key is configured there. This does not establish whether the owner has an Apple membership elsewhere. Verify Apple Developer/Play Console enrollment and app ownership, signing credentials, App Store Connect app ID, review contacts, public support inbox/URL, copyright/legal entity, territories and price, trader status if distributing in the EU, age rating and Play target-audience/content forms. These values cannot be invented. EAS Submit's Android track is intentionally internal; no store submission happened.
2. **Privacy and deletion:** the integrated 31 October audit updates policy/terms for plain-text UPI, Firebase/Expo diagnostics/providers, associated-data deletion/anonymization and durable media retries. Verify these pages on the final deployed revision and obtain owner confirmation of retention criteria; see `2026-10-31-production-flow-audit.md`.
3. **Reviewer access:** no production reviewer login was attempted and no production account was seeded. Supply a functioning private reviewer password and safe representative customer/crew records. Do not run a production wipe. Keep review accounts usable throughout review.
4. **Fresh binaries:** run final production AAB and iOS archive builds from the integrated verified commit. Confirm `GOOGLE_SERVICES_PLIST` is a production EAS file environment variable and matches `com.team24moments.app`. Android config is committed public client metadata. Confirm APNs credentials/capability and FCM delivery on a signed physical iPhone. A preview APK does not demonstrate Apple signing/build success or Google store acceptance.
5. **Runtime compatibility:** fingerprint runtime policy is configured and native/permissions/SDK changes require a new binary. Existing preview binaries on the old appVersion 1.0.0 runtime must be replaced. Preserve channel isolation (`preview` vs `production`) and inspect the final resolved fingerprint using the same EAS environment/profile used for the binary. [Expo runtime compatibility guidance](https://docs.expo.dev/eas-update/runtime-versions/).
6. **Device acceptance:** on Android API 36 and a 16 KB device plus a physical iPhone, test cold start, login/register/reset password, offline/retry, role access, notification allow/deny, push taps while foreground/background/terminated, foreground-location allow/deny, work-log start/stop/restore, actual photo saving and gallery/video behavior, and disposable account deletion. Mobile web/export and mocked tests do not prove native runtime behavior.
7. **Store graphics:** capture screenshots from the final native application using safe demo records and actual supported phone sizes; create the Play feature graphic and 512 px listing icon using approved branding. No current native screenshots or feature graphic were fabricated. [Apple screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications), [Play preview asset requirements](https://support.google.com/googleplay/android-developer/answer/9866151).
8. **Archive declarations:** inspect Xcode Organizer's privacy report and SDK manifests/required-reason API aggregation in the final archive; reconcile with store privacy labels and Play Data safety. An old generated local `PrivacyInfo.xcprivacy` or empty collection list is not evidence of no collection. Review normal Apple/Play validation warnings before rollout.

No payments, billing activation, store submission, production data writes, commit, push or deploy were performed by this subtask.
