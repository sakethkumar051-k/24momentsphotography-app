# Client changes: final local verification

Verified 29 October 2026 against the combined source brief in `docs/client-changes-2026-10-28.md`. User authorized implementation with best judgment; current app design, existing records and working modules were retained.

## Delivered

- Full requested shoot/function catalogue; per-service quantities 0–99; bride/groom/both coverage; named Other events. Customer enquiries, admin creation/editing and summaries persist these fields without inventing prices for legacy records.
- Overview quotation previews, immutable sent line items, explicit travel charges, clearer enquiry/confirmed states and submission messages. Transactional wedding quote send/accept with the viewed version prevents replacing accepted terms or accepting unseen revisions.
- Optional studio UPI ID as plain selectable text, including the first advance request. No gateway, payment link, QR, SDK, auto-verification or payment-state mutation was added.
- Admin disk register, linked logical folders, recorded capacity/used/free GB, legacy size warnings, search/edit/archive and transactional duplicate/capacity checks. Existing Gear remains available. Booking details and wedding functions share the same API-backed storage workspace.
- Team editing/archive/restore, promotion and multiple assignment capabilities. Mixed editor/shooting roles see both queues and combined history.
- Freelancer fees/payments, monthly salary obligations/payment history and allocations, internal/travel costs, per-project estimated profit and cash summaries. Attendance clock-in/out, self-only leave requests and admin approval/history.
- Home shortcuts, navigation/help for new workspaces, editable owner introduction near home-page top and existing studio logo as browser icon. Customer summary reads now run independent wedding/booking and installment/event groups concurrently.

## Final automated evidence

| Check | Result |
| --- | --- |
| `./scripts/preflight.sh --fast` | Passed: admin, mobile and functions TypeScript; **180 admin tests**, **28 mobile tests**; repository source audits |
| Isolated Firestore emulator rule suites | **2 passed**, 0 skipped, under demo projects; client requests/roles, immutable requirements and server-only storage writes |
| `NEXT_BUILD_DIR=.next-release-check npm run build` in admin | Passed optimized production build |
| Expo Android export | Passed Hermes JavaScript bundle, `tmp/client-changes-mobile-android` |
| Expo iOS export | Passed Hermes JavaScript bundle, `tmp/client-changes-mobile-ios` |
| `git diff --check` | Passed |

The fast suite skips its two emulator-gated cases by default; both were separately executed successfully with `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`. These tests used demo project IDs and cleared only their own fictional fixtures. An initial parallel build/typecheck run encountered generated Next type files being recreated; the final preflight ran after the build completed and passed. This was a verification-process conflict, not an application compile failure.

## Browser evidence

All application API writes were intercepted. Existing admin authentication was used for page access; no live booking, payment, cost, attendance or storage records were created or changed.

- `node admin/scripts/verify-disk-storage.cjs`: 320/390/768/1440px; search, legacy in-place edit, folder/function linking, registration, archives, Gear, load Retry, failed-save draft retention, stable retry ID and keyboard focus restoration. Four intercepted saves, zero page errors. Evidence: `output/disk-storage-2026-10-29/`.
- `node admin/scripts/verify-client-changes.cjs`: twelve responsive checks across costs/profit, attendance and crew editor; failed-save draft retention and same-ID retry; home shortcuts and brand favicon. Two intercepted saves, zero page errors. Evidence: `output/client-changes-2026-10-29/results.json` and screenshots.
- `node admin/scripts/verify-shoot-requests.cjs`: quantity forms at all four widths, named Other, Photography ×2 / Drone ×1 roundtrip payload and retained draft/retry ID. Two intercepted failed saves. Evidence: `tmp/shoot-requests-browser.log` and screenshots.
- `node admin/scripts/verify-booking-storage.cjs`: booking → Photos & delivery → Add folder → captured `/api/admin/disk-storage` save with correct booking and 12.5GB. Observed failing against the missed legacy form, then passing after migration; also passed at 390px. Evidence: `tmp/booking-storage-final-browser.log` and `booking-storage-api.png`.

## Independent review and fixes

The fresh integrated review is recorded in `docs/qa/2026-10-29-integrated-review.md`. Its three actionable findings were fixed:

1. **P1 booking storage bypass:** removed remaining direct Firestore form/state/write and reused `StorageRecordPanel`. The browser regression above failed before and passed after the fix.
2. **P1 quote send/accept race:** both Next and callable handlers now transact on the wedding; acceptance compares the version shown. Eight new deterministic regression tests reproduced failures before the fix and pass afterward, covering conflicting send/accept, stale versions and duplicate acceptance notices.
3. **P2 mixed team capabilities:** mobile job queries, edit queue, refresh and history follow all supported capabilities. Seven regression cases pass, including each editor/shooting capability and photographer-plus-editor.

Detailed subsystem evidence: `2026-10-29-shoot-flows.md`, `2026-10-29-studio-operations.md`, `2026-10-29-disk-storage.md` in this directory.

## Decisions and practical limits

- Team removal archives the existing UID to preserve assignments and financial history. Costs/payments are append-only; there is no destructive ledger deletion, payroll tax calculation or automatic bank verification.
- “Savings” is labeled estimated profit using agreed revenue minus committed costs. Received money and costs paid are separate. Salary cash allocations use proportional integer paise with explicit rounding; unallocated salary/overhead is not silently assigned to a wedding. Travel is manually included in a quotation and counted once.
- Disks/folders are a website management register. It does not create physical directories or scan a drive. Unknown legacy sizes make free GB an estimate until entered. Archived folders remain counted.
- Admin disk metadata resolves immediately from the register. Existing mobile denormalized disk labels/location may show a prior value after a disk rename/location edit until that folder record is saved; this avoids unbounded write fan-out.
- The owner must enter the actual UPI ID and factual introduction in Settings. Blank fields stay hidden. Support uses the existing configurable studio phone/WhatsApp.
- Independent data requests are parallelized; no claim of a measured production latency improvement is made. First-run development compilation/download time is not representative of the production build.
- Mobile exports verify code/bundling, not installed Android/iOS binaries, device keyboard behavior, signing or store review. Physical-device checks remain required before a mobile release.
- No deployment, production rule update, live data reset or Git commit was performed. The backend endpoint, updated mobile client and stricter rules need a coordinated release: older mobile versions that directly create wedding/event documents need the updated client before those writes are denied in production. Older quote clients can accept the initial version; revised quotes require a version-aware updated client.
- Unrelated pre-existing untracked artifacts were preserved.
