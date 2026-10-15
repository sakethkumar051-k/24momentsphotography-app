# Spark production readiness — 15 October 2026

Firebase remains on Spark. Authentication and Firestore stay in Firebase; authenticated server work runs in the Vercel admin app. No Cloud Functions or Firebase Storage deployment is required for these workflows. Photo delivery uses Cloudflare R2.

## Changes

- Certificates are persisted in Firestore and served as authenticated PDFs, with owner/admin authorization and bundled Latin/Devanagari fonts. Crew certificate lists no longer depend on Firebase Storage.
- Booking acceptance, assignment, crew start/completion and photo release run through authenticated API transactions. Work logs and booking status commit together. In-app alerts commit with the action; device pushes use retryable leases. Settings exposes pending push retries. Network-uncertain pushes remain at-least-once.
- Customer Profile opens `/delete-account`. Fresh authentication is required. Durable cleanup removes Auth sign-in, profile contact fields, push token and personal alerts. Pending/deleted accounts lose normal Firestore access even if cleanup is interrupted. Admin Customers exposes pending cleanup retries.
- Historical booking, payment, conversation and media records remain, as disclosed on the deletion/privacy pages. Studio retention decisions and final store declarations still need owner review.
- Missing R2 configuration now produces an actionable service-unavailable response rather than a generic internal error.

## Verified

- Full preflight: admin/mobile/functions TypeScript; 110 admin tests, 21 mobile tests; production Next.js build.
- Separate Firestore emulator permission test passed, including inactive and pending-deletion users.
- `admin/scripts/verify-spark-release.mjs` passed against disposable local emulators: certificate issuance/list/download/authorization, booking assignment and crew work logs, completion, delivery release, idempotent retries, phone-browser account deletion, Auth/profile/alert cleanup and old-token access denial.
- Notification tests include transaction rollback, failed pushes, overlapping retry leases and hiding a delivery while its push is in flight. Independent review found no remaining important issues in the final notification changes.
- Android, iOS and web production JavaScript exports succeeded. All three contain the production API origin and no QA Firebase project or local QA endpoint.
- PDF rendering inspected for accented Latin and Hindi names. Phone deletion screenshots inspected at 390px width without horizontal overflow.
- Inspection of the first signed Android bundle found dependency-added audio-library, selected-media and overlay permissions. These are now explicitly blocked; the generated Android manifest contains removal directives. Legacy write-storage permission is limited to Android 12L and older (maxSdkVersion 32), matching the installed photo-library permission checks; modern Android receives no legacy storage permission. Use the final replacement build rather than version 9 or the canceled intermediate build.
- Admin production dependency audit: zero reported vulnerabilities. This does not erase separately recorded mobile/toolchain advisories.

## Remaining external gates

- Production R2 upload signing returned an error before the guard change. Required storage secrets are missing locally and must be configured and verified in Vercel: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME and R2_PUBLIC_URL. End-to-end photo upload/download is blocked until storage is available.
- Owner will supply support email later and provide Apple Developer / Google Play access after setup. Final store listings, declarations, review account, signing/submission and store review remain pending.
- Real Android/iPhone acceptance for push, location, permissions, offline recovery and media saving remains necessary. Emulator and export checks do not establish device acceptance.
- Deployment and mobile release IDs are recorded in the completion message; use that specific revision/build rather than an older artifact.

Re-run acceptance locally with Auth on 9099, Firestore on 8080 and a Next dev server on 3100 using the `demo-24moments-qa` project and emulator environment variables. The script refuses a non-demo project or remote API origin and cleans up only its own generated records.
