# Production flow audit — 31 October 2026

This release repairs reproduced correctness, recovery and usability gaps while preserving the studio's existing features. Payments remain recorded offline; UPI is plain text. Firebase remains on Spark. Photo-cloud credentials are not configured.

## Coverage and evidence

The generated `2026-10-31-flow-inventory.json` inventories 127 TSX source files, 53 application routes and 537 source actions across web and mobile. This is a source inventory, **not a claim that all 537 actions were executed**. Native permissions, push delivery and physical hardware require separate acceptance.

| Verification | Evidence and scope |
|---|---|
| Integrated preflight | All three TypeScript projects pass; 255 admin and 58 mobile tests pass; source audit passes. Emulator-only cases also run separately below. |
| Real Firestore emulator | Seven permission/concurrency integration tests pass, no skips. Unique demo projects; no live studio records modified. |
| Web layout/navigation | Eleven main pages plus eleven booking/wedding tab states at 320, 390 and 1440 pixels: 66 checks. This verifies actual navigation and bounds, not every mutation. |
| Web form actions | Nine groups: equipment creation/checkout, crew editing, exact-paise freelancer cost, leave decision, settings validation/plain UPI, two CSV downloads and calendar navigation. Eight API writes intercepted; failed saves retain the appropriate draft and retry identity. |
| Full API + browser lifecycle | Real Auth/Firestore emulators and Next API: certificate issue/download/ownership denial, assignment, work start/retry/complete, release/retry without duplicate alerts, then phone-page account deletion and stale-token denial all pass. |
| Additional client workflows | Shoot quantities at 320/390/768/1440, failed-save retry identity, disk/folder add/edit/search/archive/register/retry and booking storage linkage pass using intercepted writes. |
| Keyboard/recovery | Customer dialog, navigation, command search, phone notification bounds; listener failures, retry actions, modal focus and Escape coverage. |
| Card-level bounds | Booking/wedding money at 320/390/768/1440; delivery stat and production rows at those widths. Also checks the booking headline includes paid installments. |
| Mobile actions | Real screen functions executed with deterministic native/network boundaries: signup profile race, account cache isolation, logout persistence, quotation version, gallery authorization, work sessions, chat drafts, notifications, media sharing/saving errors and listener recovery. These are not physical-device runs. |
| Production compilation | Optimized Next.js build and Expo Android/iOS/web exports using production public environment configuration. |
| Independent review | Focused read-only review of financial transactions, gear, deletion/media cleanup, authorization/cache isolation, work sessions and native configuration; no confirmed Critical/Important regression. Independently passed 66 focused admin and 10 mobile tests; did not rerun physical-device, native-build, full browser or emulator acceptance. |

All browser mutation tests target localhost and intercept API writes. Direct Firestore writes are blocked in the browser harness. Authenticated read-only access uses an existing administrator without publishing credentials. Emulator cleanup is limited to each test's own project.

## Reproduced changes

| Before | After |
|---|---|
| Stale quote decisions and concurrent schedules could accept outdated terms or over-allocate balances. | Expected quote versions, transactional decisions and authoritative balance/schedule checks. Paid advances cannot be reset. |
| Final balance collection could overlap pending installments; header progress omitted paid installments. | Collection waits for scheduled parts; contract/received/remaining and headline use consistent exact-paise totals. |
| Gear asset and checkout writes could diverge or duplicate on retry. | One authenticated transactional API with stable request identities, named job/function selection and consistent missing/damaged/returned states. |
| Progress updates could replace earlier history. | Dotted-field updates preserve the rest of the progress record. |
| Gallery queries could fail ownership rules, snapshots could trap loaders, and realtime updates could discard selection drafts. | Queries match permission predicates; missing/error states recover; selection drafts survive updates. |
| Crew work sessions could overlap or fail on a missing own log. | Transactional start/recovery/completion and narrowly scoped own-log rules, verified in the emulator. |
| Auth/profile initialization raced; logout deleted unrelated durable local preferences. | Registration initialization is explicit; caches reset by account; logout preserves scoped durable state. |
| Notifications/chat could lose a second draft or race local flags. | Draft preservation and serialized per-account notification writes with visible failure/retry. |
| Failed upload metadata saves could appear complete; delivery editor could close during upload. | Parent save is awaited; registration can retry without reupload; every close path respects upload/save state. |
| Customer history omitted weddings. | Both job types appear with direct links and correct contract values. |
| Small cards clipped amounts and compressed production columns. | Adaptive money/stat cards and labeled mobile production rows; tests inspect text inside cards. |
| Several controls silently failed or showed false empty states. | Inline errors, retries, busy guards, explicit labels, dialog focus management and accurate action feedback. |
| Deletion left associated personal data and could lose cloud-cleanup work. | Associated data removed/anonymized, durable media cleanup retries, legacy deletion upgrades and explicit retained-record criteria. |
| Public deletion could accept an SSR checkbox click before its handlers attached; local iOS Firebase file targeted an old bundle. | Form waits for hydration; canonical registered Firebase config matches EAS; config rejects mismatched bundle IDs before building. |
| Store icon/permissions/runtime and privacy copy did not match actual behavior. | Opaque branded 1024px icon, reduced permissions, fingerprint OTA compatibility, visible legal links and accurate plain-UPI/provider/deletion disclosures. |

The upload-dismiss regression was demonstrated failing before the guard and passing after it. Clipped currency and the inconsistent 20%/50% payment headline were similarly reproduced before their fixes. Other subsystem regressions are documented in their committed tests.

## Remaining acceptance gates

1. Configure photo-cloud credentials and test upload → delivery save → release → customer selection/download → deletion against that provider.
2. Supply Apple/Google store ownership and signing/submission configuration, legal identity/contact/territory declarations and private reviewer credentials with safe representative records. These cannot be inferred or invented. No public store submission is authorized by this report.
3. Complete physical Android/iPhone acceptance: push in foreground/background/terminated states, foreground GPS permissions and work-session recovery, photo library saving, interrupted network/cold starts and disposable-account deletion. A build, mocked action or screenshot does not prove these outcomes.
4. Capture final native screenshots/Play feature graphic and verify privacy/Data safety declarations against compiled SDK reports. Confirm any Play closed-testing requirement applicable to the owner's account.

Fresh build IDs, source revisions, deployment/rules results and artifact inspections are recorded in the accompanying release record. No claim of zero remaining bugs or guaranteed store acceptance is made.
