# Release verification continuation — 15 October 2026

This extends [the 13 October record](2026-10-13-production-checks.md). It records completed checks and remaining gates separately. The app retains the black and gold theme. Synthetic users, assignments, messages and equipment operations use only the disposable `demo-24moments-qa` emulators.

## Verified changes

- Equipment is directly accessible through Equipment/Disks tabs, with search and readable long names. Checkout selects a real booking or wedding function rather than asking for an internal ID. Transactions verify that the selected job still exists and keep checkout notes separate from job IDs.
- Equipment add, wedding-function checkout and return succeeded through the iPhone owner app. A long sample equipment name wraps within the card and sheet. Returning it removes its open checkout. The integration test also covers a missing job, booking/function links, simultaneous checkout attempts, repeated returns, legacy ledger records and failed returns without partial changes.
- Crew search and role filters expose all five choices within the phone width. Filtering for team lead and searching `lead 10` returns the correct seeded member. Names sort numerically. Failed directory reads show a retry action rather than an empty-team result.
- Owner Home, Jobs/function details and lead roster, assignment selection/date/save, Finance, Storage, Schedule, Crew, Profile, Alerts and sign-out have been inspected on the iPhone simulator. Schedule shows exactly seven dates and correctly orders mixed bookings/functions by their actual start time.
- After a full reload, back navigation from Storage opened under More returns to More. Fast Refresh alone did not recreate the navigator's history configuration; the full reload resolved that testing discrepancy.
- Photographer sign-in, Jobs and Work load the correct account's data. Starting `qa-mobile-photographer-1` succeeded through the updated QA API. A 2.5-hour work log was saved and verified in Firestore after an interrupted UI call; it was not submitted twice.
- Videographer Jobs, event detail/team roster, completed history, Work, Alerts, certificates empty state, Profile and sign-out were inspected. Starting the seeded video assignment succeeded through the QA API. Its alerts remained separate from the photographer and owner accounts.
- Crew Jobs now display and order functions by their actual start time rather than the timestamp used to store the date. A regression test failed before the fix and passed afterward; native cards show Sangeet at 7 PM and Wedding at 8 AM. Missing dates/times have explicit labels. Assignment counts are withheld while loading or failed rather than implying zero work.
- Customer 2 completed the wedding inquiry wizard with optional times left blank. Submission succeeded, the confirmation showed all three next steps and both footer actions without overlap, and View My Weddings displayed the newly created inquiry alongside the existing wedding. Screenshot: `output/qa-20261013/ios-inquiry-confirmation.png`.
- A one-step increase in iOS preferred text size reproduced clipping in the wedding name and bottom navigation. The wedding title now wraps without a line cap and navigation labels allow two centered lines. The increased-size screenshot shows the full couple name and all five navigation labels. The original simulator size was restored. Screenshot: `output/qa-20261013/ios-wedding-larger-text.png`. This is a focused check, not a full extreme-accessibility-size pass.
- Opening the software keyboard reproduced a customer date-change sheet hiding its note and send action. Its backdrop now avoids the keyboard and its content scrolls. The note and send action were visible above the keyboard after the fix. A sample note was entered, the date-change request submitted after keyboard dismissal, and the pending-request card replaced the request controls. Screenshot: `output/qa-20261013/ios-request-keyboard.png`. Android keyboard behavior still requires a native-device pass.
- Legacy wedding venues and team-lead names are visible. Customer function lists now retain undated records and sort same-day functions by start time. Owner date-dependent query keys include the date, preventing yesterday's cached rows from being reused under today's heading.
- A zero monetary balance displays as ₹0; unknown or invalid amounts remain distinct.

## Automated and build evidence

| Check | Result |
| --- | --- |
| Admin, mobile and Functions TypeScript | Passed |
| Admin unit tests | 87 passed |
| Mobile unit tests | 21 passed |
| Next.js production build | Passed with Next 15.5.27 |
| iOS, Android and web production exports | Passed |
| Release bundle configuration scan | Eight bundles checked; no QA project, localhost API or local Auth endpoint matches |
| Expo Doctor | 17/17 passed |
| Real client sign-in/data/permission reads | Ten customers, photographers, videographers, leads and editors, plus one owner passed |
| Clean admin and Functions npm installs | Passed without bypassing peer checks |
| Firebase Functions runtime validation | Exact engine `22` resolves to `nodejs22` |
| Equipment transaction integration | Passed in the disposable emulators |

The dependency update required compatible React 19 icons and Firebase 12 rules-testing packages; code review reproduced the previous clean-install failures. It also caught Firebase CLI rejecting `22.x` as a Functions runtime. Both failures were corrected and checked before integration. Expo's patched image-size dependency requires the checked-in Metro compatibility patch, which is applied by `postinstall`; a clean mobile install and all-platform exports exercised that path.

Production builds and the running local Next development server now use separate generated folders. A prior build overwrote the development cache and caused a local assignment request to fail. The app displayed the failure, left the assignment unchanged, and the retry succeeded after the server restarted. This was a QA server configuration failure, not evidence that the public backend was unavailable.

## Dependency and security limits

`npm audit --omit=dev` reports zero advisories for admin and Functions. Mobile still reports 41 affected dependency entries: 19 moderate and 22 high, with no critical entries. These include inherited package chains, not 41 independently validated application vulnerabilities.

The remaining direct advisory sources are braces, node-forge, decode-uri-component, sprintf-js and uuid. Braces, node-forge and sprintf-js had no compatible published fixed versions at the time checked. The patched decode-uri-component release changes to ESM, so forcing it into query-string 7's CommonJS dependency is not an established safe fix. Review found current Expo Router callers using query-string serialization and URL.searchParams for incoming queries; no concrete application execution path into the vulnerable decoder was confirmed. This does not establish that all dependency findings are harmless. Resolve or explicitly assess them before public launch; do not use a forced framework downgrade to make the audit output green.

The requested deep security scan plugin previously failed before starting because this task lacked a compatible managed filesystem permission profile. No completed deep scan or clean repository-wide security result is claimed.

## Remaining release gates

- Finish full keyboard/larger-text checks, certificate download, and remaining error-path acceptance. Prior lead/editor/customer coverage is in the earlier record; it does not prove every role's every feature was tested.
- Test on real Android and iPhone devices, including push, permission denial/approval, GPS, media saving, app suspension, offline recovery and account switching. No Android native UI pass is claimed.
- Verify in-app account deletion, recent-login recovery, associated-data handling and a public deletion-request webpage. Store privacy declarations and review accounts must match the production implementation.
- Apple Developer enrollment, iOS distribution signing, TestFlight/App Review and Google Play setup/testing/submission remain account-owner requirements. See [the release guide](../production-release-guide.md).
- A signed Android build for the previous `576ca14` revision finished successfully (EAS build `6639ea0a-b072-4a67-9ffc-95afdf927938`, version code 4). It does not contain this continuation's latest changes. Queued version-code 5, 6 and 7 builds were cancelled as subsequent crew-time, larger-text and keyboard fixes superseded them. Create and verify a replacement build from the final revision before store testing.
- Source changes to Cloud Functions have compiled and passed runtime validation; deployment of those SDK/runtime updates to the live Firebase Functions environment is not claimed here.

Public mobile release acceptance remains incomplete. Web deployment, unit tests and simulator screenshots alone do not establish production readiness for both stores.
