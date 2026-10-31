# Production flow audit and store readiness

> **For agentic workers:** Execute the scoped work in parallel, reproduce failures before fixing them, and report measured coverage rather than inferring behavior from screenshots.

**Goal:** Complete a functional and usability audit of the existing studio web and mobile application, repair reproducible gaps, and prepare verifiable Android/iOS release artifacts.

**Architecture:** Preserve the Next.js API, Firestore permissions and Expo role-based application. Exercise UI actions against isolated/intercepted fixtures, and exercise backend outcomes through regression tests and uniquely scoped emulator data. Production checks remain read-only.

**Tech Stack:** Next.js/React, Expo/React Native, Firebase Auth/Firestore, Playwright, Node test runner, EAS.

**Spec:** The user's request to test every flow/button, improve UI/UX, and prepare both stores; existing client requirements in `docs/client-changes-2026-10-28.md` remain binding.

## Global constraints

- Preserve features and the existing visual identity; improve task completion and accessibility.
- No payment gateway or payment deep link: the studio UPI ID is plain text.
- Firebase remains Spark. Photo-cloud credentials are a known external blocker.
- Never create test bookings/payments/messages in the live studio database.
- Do not equate a screen capture, web export, or build with native-device acceptance or store approval.
- Preserve unrelated untracked work and existing remote signing credentials.

## Review focus

1. Stale quotes, double taps, concurrent requests and retries must not change the financial agreement or duplicate records.
2. Missing/forbidden records and network errors must stop loading and provide a useful recovery action.
3. Keyboard, focus, small screens, long names and large text must keep every action reachable.
4. Every role must see only authorized data and actions, including mixed crew/editor capabilities.
5. Release permissions, privacy claims, account deletion and store configuration must match actual implementation.

## Task 1 — Inventory and behavioral coverage

- [x] Inventory every route and source action; record the test method and result separately for navigation, forms, mutations and native integrations.
- [ ] Create isolated fixtures and run every reachable web action at desktop and phone widths, including empty/error/retry states and modal keyboard paths.
- [x] Trace mobile customer, crew and admin actions; run available native/emulator tools and explicitly record unavailable device-dependent checks.

## Task 2 — Correctness fixes

- [x] Write failing regression cases for financial lifecycle, concurrency, permissions, record listeners and draft preservation findings.
- [x] Apply minimal fixes in the authoritative API and relevant mobile/web callers.
- [x] Run regression tests and repeat the original failing UI actions.

## Task 3 — UI/UX refinements

- [x] Repair inaccessible dialogs, misleading empty/error states, silent failures, clipped controls and inconsistent task labels where reproduced.
- [ ] Verify long/short/missing data, 320/390/768/1440px layouts, keyboard navigation and zoom without adding test controls to production.

## Task 4 — Store preparation

- [x] Verify current official Apple, Google and Expo requirements, generated native permissions, SDK targets, identifiers, privacy declarations and signing setup.
- [x] Repair concrete configuration/asset issues and prepare accurate store metadata and owner-dependent submission requirements.
- [x] Produce Android APK/AAB and iOS build artifacts when credentials allow, recording exact source revisions and any build failures.

## Task 5 — Integrated release verification

- [x] Run TypeScript, meaningful unit/API/rules regressions, source audits and production builds.
- [ ] Review the final diff and retest the full cross-role lifecycle after integration.
- [x] Push and deploy the verified revision and rules; check production read-only endpoints and report remaining external/device/store gates accurately.

## Measured status — 31 October 2026

See `docs/qa/2026-10-31-production-flow-audit.md` for executed coverage. The source inventory is complete; all 537 source actions are not individually runtime-verified. Broad mutation/native acceptance tasks stay open where evidence is incomplete. Native store credentials, physical devices and photo-cloud configuration remain external gates. Release/build results are recorded separately.

Native simulator build succeeded, compiled configuration inspected, and simctl install/launch succeeded. The owner unlocked the Mac and selected unauthenticated native checks; launch/auth validation/navigation/legal links and the compatible accessibility update were verified, as recorded in `2026-10-31-native-smoke.md`. Authenticated/physical-device acceptance remains separate. Signed iOS production is blocked by absent Apple distribution credentials. See `docs/qa/2026-10-31-release.md`.

## Authenticated native sample-user follow-up

The user now requests sample-user authentication and testing. Execute inline using the existing guarded emulator setup and a separate `qa-simulator` EAS profile. This supersedes the earlier choice to limit native checks to unauthenticated screens.

- [x] Add and regression-test QA build isolation: a visibly named QA binary, a dedicated QA channel, demo-only Firebase project, loopback-only API/emulators and disabled OTA. Production configuration stays unchanged.
- [x] Start dedicated Auth/API QA services and install rules/fixtures only in `demo-auth-20261031`; preserve the existing Firestore emulator's other projects.
- [x] Seed sample customers and all crew/admin roles; verify actual sign-in and role permissions through the client SDK.
- [ ] Build/install the QA simulator app and sign in through native UI. Exercise customer quotation/payments/gallery/chat/profile, crew assignments/work logs/editor status, and admin views where exposed, recording executed actions separately from source coverage.
- [ ] Reproduce/fix any failures, rerun meaningful regressions, record evidence and push any changes. Keep local QA configuration off production OTA channels and do not create live studio test records.

See `docs/qa/2026-10-31-authenticated-samples.md`: all 51 sample accounts passed SDK sign-in and role data reads; 12 real HTTP lifecycle groups passed. Two reproduced monetary display bugs have regression coverage. The isolated QA simulator build finished and was installed/launched, but native authenticated UI checks are pending because the Mac locked before interaction.
