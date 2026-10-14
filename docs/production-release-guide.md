# Team24Moments — Android and iPhone release guide

Prepared on 14 October 2026; updated on 15 October 2026. This guide separates the things you need to arrange from the engineering checks needed before public release. A successful build does not mean the app is already published.

## Start with these requirements

| You arrange | Android / Google Play | iPhone / App Store |
| --- | --- | --- |
| Developer account | Google Play Console | Apple Developer Program |
| Published account owner | The studio owner or its registered business | The studio owner or its registered business |
| Registration cost | US$25 once; checkout handles local payment details | US$99 annually, with local pricing where available |
| Identity | Complete Google's identity/contact verification and any device verification requested | Apple Account with two-factor authentication and identity verification |
| Business account | Organization enrollment needs a D-U-N-S number, matching legal name/address, website and verified business contacts | Organization enrollment needs a legal entity, D-U-N-S number, authority to sign agreements, business email and working website |
| Testing devices | At least one real Android phone; recruit additional testers if required | At least one real iPhone; install TestFlight after enrollment |
| Store material | Logo, screenshots, descriptions, support contact, privacy and deletion URLs | Logo, screenshots, descriptions, support contact, privacy URL and review login |

The registration fees and verification steps come from [Google's signup guide](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en-en) and [Apple's enrollment guide](https://developer.apple.com/help/account/membership/program-enrollment/). For Apple, an individual or sole proprietor's legal personal name appears as the seller; an organization uses its verified legal entity name. Choose the account type that matches the studio's actual legal status.

Keep ownership with the studio. Enter passwords and verification codes directly into the official sites or local credential prompts. Invite collaborators through the stores' user-management features.

For Google organization enrollment, obtain the D-U-N-S number early: Google says this can take up to 30 days. The name and address must match the organization's Google Payments profile. See [Google's account information requirements](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en-en).

## What is already prepared in this project

| Item | Current configuration |
| --- | --- |
| App name | Team24Moments |
| Android package and iOS bundle ID | `com.team24moments.app` |
| Expo project | `sakethkumar051/team24moments` |
| Repository | `sakethkumar051-k/24momentsphotography-app` |
| Production API | `https://admin.team24momentsphotography.in` |
| Production Firebase project | `moments-app-621be` |
| Android signing | Existing EAS-managed keystore; signed AAB build has succeeded |
| iOS Firebase configuration | Registered for the correct bundle ID; plist supplied through EAS secrets |
| iOS distribution signing | Pending Apple Developer enrollment and credential setup |
| Android submission profile | Internal testing track, not a public production rollout |
| QA data | Disposable local emulators; never upload those sample accounts to production |

Use the established package/bundle identifier when creating both store records. Changing an identifier after release creates a different app. Keep the existing Android upload key unless a deliberate key-reset process is required.

The current verification record is [the QA report](qa/2026-10-15-release-checks.md). Remaining device checks, dependency findings, privacy/deletion checks and signing setup are release gates.

## Android: from account to public release

1. Create and verify the [Google Play Console account](https://play.google.com/console/signup). Complete the tasks shown on its dashboard.
2. Create the Team24Moments app record. Select the correct app name, contact details, distribution countries and free/paid setting.
3. Complete the store listing and App content declarations: Data safety, privacy policy, account deletion, app access/review login, content rating, ads and audience. Answers must match the app and its included SDKs.
4. Configure Google Play App Signing and retain the current EAS upload key.
5. Set up the Google service account for EAS Submit, give it the needed access to this app in Play Console, and assign its JSON key to the app in EAS credentials. This key is separate from Firebase's `google-services.json` file.
6. Build a verified revision and upload it to **internal testing**. A production profile generates an `.aab`; it is a store upload file, not an APK to tap-install on a phone. Follow [Expo's Android submission guide](https://docs.expo.dev/submit/android/).
7. Install through the Play testing link on real phones. Test customer, photographer, videographer, lead and editor flows; permissions; notifications; location; photo delivery; failed networks; sign-out; account switching; and larger text. Resolve Play's pre-launch report findings.
8. Run the required closed test and apply for production access if Google requires it. **For personal accounts created after 13 November 2023, at least 12 testers must stay opted in continuously for 14 days.** Emulator sample users do not satisfy this requirement. See [Google's testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en-en).
9. After access and app review are approved, create a production release from the accepted build. Use a staged rollout and monitor crashes, failed sign-ins and support reports before expanding it.

Current Google Play submissions for ordinary phone apps must target **Android 16 / API 36 or higher**. Verify the final AAB's target SDK and native-library compatibility rather than inferring them from a successful build. See [Google's target API requirements](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en-sg).

## Apple: from enrollment to App Store release

1. Enroll through the [Apple Developer Program](https://developer.apple.com/programs/). Wait for membership approval, accept the agreements and complete the purchase. A free Apple Account alone cannot publish to the App Store.
2. Open [App Store Connect](https://appstoreconnect.apple.com/), create the iOS app record and choose `com.team24moments.app`. Record the Apple Team ID and the app's numeric Apple ID. The numeric app ID becomes `ascAppId` in `eas.json`; it is not your Apple login email.
3. Run the iOS credentials command below. Sign in locally with the enrolled account, select its team and allow EAS to configure the distribution certificate and provisioning profile. Configure the APNs push key and Firebase Cloud Messaging connection as needed; the Firebase plist alone does not configure Apple push delivery.
4. Configure an App Store Connect API key for EAS Submit. Add the real `ascAppId` to `submit.production.ios`. Follow [Expo's iOS submission guide](https://docs.expo.dev/submit/ios/).
5. Produce the signed iOS build using an EAS image that meets Apple's SDK requirements. **Since 28 April 2026, App Store Connect uploads require Xcode 26 or later and the corresponding iOS 26 SDK or later.** Check the actual build log. See [Apple's SDK requirements](https://developer.apple.com/news/upcoming-requirements/?id=04282026a).
6. Upload the verified build, then distribute it through TestFlight. Internal team testing and external customer testing are different; the first build for an external testing group needs Beta App Review. See [Expo's TestFlight guide](https://docs.expo.dev/submit/testflight/).
7. Complete App Store metadata, screenshots, age rating, App Privacy, support URL, privacy URL, export-compliance answers and review notes. Provide a working review account and keep its backend available. Apple's [review preparation guide](https://developer.apple.com/app-store/review/) explains what reviewers need.
8. Choose the tested build in App Store Connect and submit it for App Review. Uploading through EAS puts a build into App Store Connect; public App Store release is a separate step. Choose manual release if you want control over launch timing.

## Store content and privacy work to finish

- Confirm the public privacy policy explains collected data, its purposes, retention, deletion, service providers and contact details. Inventory Firebase authentication, push tokens, Crashlytics, customer/crew profiles, messages, delivered media, payment records and crew location against the actual implementation. Do not guess the Data safety or App Privacy answers.
- Test account deletion end to end. This project has a customer deletion button, but its recent-login failure handling and removal of personal data still need acceptance testing. Apple's requirement is account deletion, not only deactivation. See [Apple account deletion guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/).
- Provide a public website path that lets people request account and associated-data deletion without reinstalling the app. A dedicated deletion page has not been verified in this repository. Google requires both the in-app path and the web resource for apps that offer account creation. See [Google account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en).
- Prepare screenshots from the final, tested app at the dimensions each store currently requests. Include customer and crew use where appropriate; avoid emulator debug overlays, temporary QA labels and real customer personal data.
- Arrange a dedicated, safe review account. Confirm it can reach representative screens on the production backend; the 51 local emulator users are not store review accounts.
- Provide the final support email, studio contact, launch countries, app descriptions and approved business identity.

## Engineering commands — after the release gates pass

Run commands from the correct project. The active implementation is currently in this managed worktree:

```sh
cd /Users/sakethkumar/.codex/worktrees/wedding-workflow/24moments-app/mobile
npx eas-cli login
npx eas-cli credentials --platform android
npx eas-cli credentials --platform ios
```

Build a reviewed commit, then submit its **specific build ID** so an older build cannot be selected accidentally:

```sh
EXPO_NO_DOTENV=1 npx eas-cli build --platform android --profile production
EXPO_NO_DOTENV=1 npx eas-cli build --platform ios --profile production
npx eas-cli submit --platform android --profile production --id <verified-android-build-id>
npx eas-cli submit --platform ios --profile production --id <verified-ios-build-id>
```

Replace the angle-bracket placeholders with the IDs returned by EAS. Android submission currently goes to internal testing. Finish the store's release steps before public distribution. Store credentials are entered locally or stored as EAS/CI secrets, not committed to Git.

## Final release gate

Before public launch, record all of these as passed:

- Automated checks, production bundling, native signed builds, current SDK compatibility, and dependency-advisory review.
- Real Android and iPhone role workflows, small screens, larger text, keyboards, safe areas and dropdown/sheet behavior.
- Production authentication and permissions; no sample data, local URLs or emulator project settings in release bundles.
- Push delivery and correct account routing; location permission denial and approval; media download/save; offline recovery; duplicate submissions.
- Account deletion and its web resource; store privacy declarations; production review login; working support/privacy URLs.
- Store testing requirements and reviews; an agreed launch revision and a recovery plan.

Build and submission automation can be added after account setup. Keep internal/testing uploads separate from the decision to publish publicly, and recheck store requirements at the time of submission.

## What to provide after you complete account setup

Send the non-secret details: Google Play account type and verification status; Apple membership approval and Team ID; App Store Connect numeric app ID; support email and studio phone/WhatsApp number; approved legal/business name; intended launch countries; and tester availability. Tell me when the signing and submission credentials are configured locally. This is enough to connect the remaining release steps without sharing account passwords in chat.
