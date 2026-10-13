# Release verification — 13 October 2026

## Environment and scope

Worktree: `codex/wedding-workflow`. Repository: `sakethkumar051-k/24momentsphotography-app`.
All synthetic records and account mutations used `demo-24moments-qa` Firebase emulators. No sample users were created in production. The black and gold theme is preserved.

## Checks completed

- Admin, mobile and Functions TypeScript checks pass.
- 86 admin and 14 mobile automated tests pass.
- Next.js production build passes.
- Expo production exports pass for iOS, Android and web. This verifies bundling; it does not substitute for a native device test.
- 51 seeded accounts authenticate and read their role-specific profiles, assignments, bookings/weddings and notifications. There are ten customers, photographers, videographers, team leads and editors, plus one owner.
- iOS simulator UI: customer Home, Weddings, booking list/details, wedding Now/Bride/Groom/Album/Pay, alerts and profile; long profile name saves and reloads; customer booking chat sends and persists a QA message.
- iOS simulator UI: lead Jobs/event details, stage advancement, Work, invalid hours rejection, valid work log submission, blocked/completed transitions, History, certificate empty state, alerts/profile and public terms page.
- iOS simulator UI: editor completed queue, History, opening a completed assignment and crew chat; editor QA message sends and persists.
- Admin browser: customer list/details with long names, weddings and populated event workspace, delivery stages. Width tested at 1280 and 390 pixels. At 390 pixels the document has no horizontal overflow. A seeded disk stage change saves and appears in history.
- Prices & packages page, sidebar entry, home shortcut, pickers and admin mutation routes removed. Existing quotation/payment records are retained.
- Correct production iOS Firebase registration created for `com.team24moments.app`; matching Firebase plist configured as an EAS file secret in production and preview.
- Release profiles disable local dotenv loading. QA artifacts are excluded from EAS archives.

## Fixes found through seeded testing

Customer lists no longer depend on a separate browser Firebase session. New bookings and wedding summaries refresh when the screen gains focus. Legacy services have readable labels. Function titles wrap; album/disk progress fits the phone and exposes readable stage details. Mobile workflow footers have dedicated space and the customer tab bar is hidden during request/confirmation flows. Wedding countdowns use calendar dates. Crew active jobs keep unfinished overdue events and completed events are reachable through History. Crew profile counts use the same history source. Editor History opens completed work rather than an empty active queue. Undated assignments are no longer omitted by an orderBy query. Certificate errors are no longer displayed as an empty collection. Crew event screens no longer attempt to fetch the private wedding document.

## Remaining verification limits

The Mac locked during simulator testing. The remaining mobile admin screens, request confirmation screen after this latest revision, Android native UI, larger accessibility text, physical-device GPS/push and certificate download have not all been exercised in this pass. No Android simulator/SDK is installed on this Mac. A production JavaScript export is not a signed store build or App Store/Play release. These checks must not be described as completed until their results are recorded.
