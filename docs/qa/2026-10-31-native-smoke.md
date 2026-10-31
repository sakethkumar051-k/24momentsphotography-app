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
| Empty-email Forgot password | “Enter your email first, then tap Forgot password”; no reset email sent. |
| Confirm-password visibility | Icon toggles between hidden/visible states. |
| Registration Privacy Policy | Safari renders the deployed Privacy Policy, dated 30 October 2026. |
| Registration Terms of Service | Safari renders the deployed Terms of Service, including plain-text UPI disclosure. |
| Software keyboard | Focused registration name input remains visible above the software keyboard; Next hands off to email and displays the email keyboard. |
| Updated confirmation toggle | Native button name changes from Show confirm password to Hide confirm password; blank-registration validation still appears after the update. |
| App background and resume | Home/app icon navigation returns to registration with the current form state. |

## Findings and fixes

Native accessibility inspection exposed password visibility toggles as icon glyphs without useful action names, input fields without explicit labels and auth navigation without link roles. The login and registration inputs now have explicit accessibility labels/autofill hints; each visibility toggle has a dynamic Show/Hide action name and button role; auth navigation has named link roles. Registration copy now describes studio updates instead of implying cash-only payments.

Two regression cases failed before the change and pass after it. Mobile TypeScript passes; the complete mobile unit suite has 60 passes, no failures and two separately exercised emulator-only skips. Native runtime fingerprints remain unchanged for Android/iOS, allowing a JavaScript update to the already-built binaries. Preview updates were published from `741bd754550832362e2bf300d62df34f941607bd`: iOS group `63db75f8-bfa7-4608-b826-1547b0f0d691`, Android group `bbb9770b-b12f-4311-b33f-b07461296d24`. Cold-launching the existing simulator binary downloaded/applied the update: the native tree now explicitly names Email/Password, Show/Hide password and Create account as a link. Registration renders the corrected studio-updates copy and named input fields. Production publication succeeded for the same commit and runtimes: iOS group `dcb4cda3-187a-4337-87de-39e3c7cb7027`, Android group `279da891-695f-4ba4-920d-3ae7814232f9`. Preview and production channel mappings were inspected before publishing; channel isolation is preserved. The APK/AAB embedded bundles retain their recorded source revision and receive this compatible JS update at startup when online.

## Limits

Authenticated customer/crew/admin flows, actual registration/reset delivery, physical-device push/GPS/media saving and store submission remain outside this unauthenticated run. This simulator result does not replace device acceptance or store review.
