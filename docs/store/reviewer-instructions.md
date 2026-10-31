# Team24Moments review instructions

Bundle/package: `com.team24moments.app`. This app supports real-world studio photography and videography services. It has customer, crew and studio staff roles.

## Supply privately before submission

- Provide a working customer reviewer account and password in App Store Connect / Play Console App access. The configured reviewer address is `reviewer@24moments.app`; **account existence and password have not been verified by this audit**.
- Provide a separate restricted demonstration crew account with an assigned shoot if reviewers must test crew work logs. Do not give reviewers a production administrator account or real client records.
- Keep each demonstration account active throughout review and populate a quotation, booking, conversation and delivered-media sample with permission to share it. Do not require an OTP or staff intervention.
- Give Apple the actual review-contact name, email and phone. Never paste credentials into this repository or a public issue.

## Customer route

1. Open the app and sign in with the privately supplied customer reviewer credentials.
2. Open Bookings and the demonstration session. Inspect the quotation and the amounts recorded by the studio.
3. Open the conversation to see the studio messaging experience. Use only the demonstration session for any review test message.
4. Open delivery/gallery content. Save a photograph if desired; the app requests add-only photo permission on iOS and does not browse the camera roll.
5. Open Profile for Privacy Policy, Terms of Service, studio help and Delete account. Delete account opens the direct authenticated deletion website. Use a separate disposable review account for destructive deletion testing.
6. If prompted, notification permission can be denied and the app remains usable.

## Crew route

1. Sign in with the privately supplied demonstration crew credentials.
2. Open the assigned shoot and select the start/check-in action. Foreground location is used while the assigned shoot screen is active to record venue arrival/work logs. No background location permission is requested.
3. Stop the work log before signing out.

## Payments and permissions

The app has no payment gateway, checkout, Apple IAP or Play Billing. Any displayed studio UPI ID is selectable plain text. Customers arrange payment directly with the studio for the in-person service; studio staff record receipt. Never describe it as a digital-content purchase or cash-only service.

Customer login should not ask for location. Android 13+ does not need broad media read access to save delivered photographs. On Android 12L and earlier, the SDK can request the legacy write permission; it is capped at API 32. Camera, microphone, background GPS, advertising ID and media-read permissions are blocked in the release configuration.

## Submission gate

Read `docs/qa/2026-10-29-store-readiness.md` and `docs/store/privacy-data-inventory.md`. Verify the live legal pages match the submitted binary and actual deletion behavior. Do not seed or delete production accounts just to complete this checklist. See `docs/qa/2026-10-31-release.md` for the inspected version-code-15 internal APK, version-code-14 store AAB and iOS build outcome. Internal/simulator builds do not establish store acceptance.
