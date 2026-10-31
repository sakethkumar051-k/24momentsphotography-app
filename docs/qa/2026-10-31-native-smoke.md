# Native iOS follow-up — 31 October 2026

The owner unlocked the Mac and explicitly selected **unauthenticated checks only**. No production customer account was created, no password-reset email was sent and no booking/payment/message was submitted.

Environment: EAS simulator build `9dff9f30-9b03-47b7-b31d-a3dffa8e225d`, iPhone 17 / iOS 26.4. Native app package/config inspection is in `2026-10-31-release.md`.

## Executed native checks

| Action | Observed result |
|---|---|
| Launch app | Branded login screen renders without a crash. |
| Submit blank login | “Enter an email address”. |
| Submit invalid email | “Enter a valid email address”. |
| Valid-shaped test email, blank password | “Enter your password”; no authentication request. |
| Create account navigation | Native registration form opens. |
| Submit blank registration | Inline name/email/Indian-phone/password validation appears; form remains usable. No account creation. |
| Confirm-password visibility | Icon toggles between hidden/visible states. |
| Registration Privacy Policy | Safari renders the deployed Privacy Policy, dated 30 October 2026. |
| Registration Terms of Service | Safari renders the deployed Terms of Service, including plain-text UPI disclosure. |
| App background and resume | Home/app icon navigation returns to registration with the current form state. |

## Findings and fixes

Native accessibility inspection exposed password visibility toggles as icon glyphs without useful action names, input fields without explicit labels and auth navigation without link roles. The login and registration inputs now have explicit accessibility labels/autofill hints; each visibility toggle has a dynamic Show/Hide action name and button role; auth navigation has named link roles. Registration copy now describes studio updates instead of implying cash-only payments.

Two regression cases failed before the change and pass after it. Mobile TypeScript passes; the complete mobile unit suite has 60 passes, no failures and two separately exercised emulator-only skips. Native runtime fingerprints remain unchanged for Android/iOS, allowing a JavaScript update to the already-built binaries. Publication and native reinspection results are recorded below after verification.

## Limits

Authenticated customer/crew/admin flows, actual registration/reset delivery, physical-device push/GPS/media saving and store submission remain outside this unauthenticated run. This simulator result does not replace device acceptance or store review.
