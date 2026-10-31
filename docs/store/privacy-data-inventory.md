# Privacy declaration worksheet — 29 October 2026

This is evidence for the studio owner to complete Apple App Privacy and Google Play Data safety. It is **not a submitted declaration**. Do not select “no data collected.” Classify the final binary and deployed services together, including SDK defaults and service providers. Whether a provider is “sharing” under Play's processor exception, and whether a data category is linked to identity, must be answered using actual provider agreements and deployment settings.

| Data / likely store category | Observed collection and purpose | Evidence and qualifications |
|---|---|---|
| Name, email, phone / contact information | Customer registration, account access and booking contact | `mobile/app/(auth)/register.tsx`; `users` profile. Email/password sign-in uses Firebase Auth JS SDK; do not describe passwords as plaintext storage. |
| User ID / identifiers | Auth UID associates profiles, bookings, messages and logs | `mobile/lib/firebase.ts`, `mobile/hooks/useAuth.ts`; role controls access. Treat user-associated studio data as linked to identity. |
| Device/install identifiers | FCM token stored against the signed-in UID; Firebase Installations supports native messaging | `mobile/hooks/useAuth.ts`; account token removed on sign-out/deletion. Native FCM SDK has automatic metadata collection. |
| Precise location | Foreground crew coordinates sent in work logs for assigned shoots | `mobile/app/(photographer)/job/[id].tsx` and wedding-event screen. Polling while active, not background GPS. Customer accounts do not use this. Permission denial must be device-tested. |
| Other user content: messages | Customer/studio booking conversation | Booking and wedding conversation flows, stored in Firestore. This is private service communication, not a public social feed. |
| Photos and videos | Delivered session media, gallery references, downloads | Firestore media references and studio object storage. Add-only library saving does not read the customer's device library. Account-associated delivered media may still count as collected/linked content. |
| Purchase history / other financial information | Quotations, advances, installments, discounts, recorded offline/UPI payment amounts and references | This is real-world service bookkeeping. No gateway/card entry, account/routing/card number collection observed. Check what staff enter into free-text payment references. |
| Crash data, diagnostics, device information | Native Firebase Crashlytics enabled in root layout; logger records errors and warnings | `mobile/app/_layout.tsx`, `mobile/lib/log.ts`, RNFirebase Crashlytics plugin. It is active in native release builds. No explicit Crashlytics user ID set was found; do not infer no identifiers from that. Review final Firebase native manifests. |
| App/device/update metadata and network information | Expo Updates checks/fetches updates on launch; server requests necessarily convey network metadata | `mobile/lib/ota.ts`, `app.config.js`. Include Expo/EAS as applicable in the policy and assess retained SDK/server metadata rather than assuming it is anonymous. |
| Crew work/employment details | Role, assignments, on-site times and work/compensation records | Crew/admin workflows. Scope access and retention separately from customer self-registration. |

No ad SDK, cross-app tracking request, Firebase Analytics package or social-login provider was found in the current mobile dependencies/application code. Android advertising ID is explicitly blocked. Native Firebase Auth and `react-native-maps` remain installed; Maps has no rendered `MapView` use found in the current app. Their presence still requires inspecting the final archive/SDK manifests; unused package presence alone is not proof of data collection or its absence.

## Account deletion and retention

Customer Profile links directly to `/delete-account`. The website signs in again to confirm ownership and calls authenticated deletion. At audit start, `admin/lib/account-deletion.ts` removed Firebase Auth access, profile contact fields, FCM token and server notifications, while leaving an inactive UID tombstone and historical bookings/payment/conversation/media records. Other agents may improve this during the release pass; inspect final code and live deployment before completing the forms.

The owner must identify any lawful reason to retain each category, give a concrete retention period or criterion, and erase/anonymize associated personal information that has no retention basis. A broad claim that all conversations and media remain forever as “service records” is not sufficient evidence of compliance. The public policy, deletion page, actual deletion implementation and console answers must agree. Existing session caches and locally saved photos should be explained where relevant; deleting a studio account cannot erase a photograph already saved into a user's library.

## Official references reviewed on 29 October 2026

- [Firebase Apple data disclosure guide](https://firebase.google.com/docs/ios/app-store-data-collection): SDK manifests do not replace declarations for data the app chooses to store. Inspect all direct and transitive native targets.
- [Firebase Android data disclosure guide](https://firebase.google.com/docs/android/play-data-disclosure): review native Auth, Messaging, Installations and Crashlytics against actual versions, options and data passed to them.
- [Apple account deletion guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/): support deletion initiation within the app; a direct website completion link is supported; remove associated personal information except justified required retention.
- [Play account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111): both an in-app path and a functional, clearly identified external deletion resource are required for apps that create accounts.
- [Apple privacy manifests](https://developer.apple.com/documentation/bundleresources/adding-a-privacy-manifest-to-your-app-or-third-party-sdk): validate SDK manifests and required-reason API declarations in the actual archive. Do not invent required-reason codes or replace SDK manifests with an empty “no data” claim.
