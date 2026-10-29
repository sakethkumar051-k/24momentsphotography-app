# Admin disk storage verification — 29 October 2026

Implemented locally against Task 3 of `docs/superpowers/plans/2026-10-28-client-changes.md` and `docs/client-changes-2026-10-28.md`.

## Delivered

- `/storage` retains its Gear & kits tab and adds a disk register with name, drive number, physical location, capacity GB, recorded usage/free GB, linked folder records, search, per-disk filtering, and archive visibility.
- Disk and folder creation/editing use the protected `/api/admin/disk-storage` endpoint. Folder targets include existing standalone bookings and wedding functions. The API validates that the corresponding booking or wedding plus nested function exists.
- `StorageRecordPanel` uses the same workspace and API, scoped to the current booking/function. It no longer writes directly from the browser to Firestore.
- GB accepts finite nonnegative values with up to three decimal places; disk capacity must be positive. Capacity reductions, folder additions/edits/moves, duplicate folder paths and duplicate disk identities are validated transactionally.
- Every write reads and updates `storageRegistry/state` so concurrent writers retry against current disk/folder records. The transaction reads `storageDisks` and the single existing `storageRecords` collection before validating. Stable record UUIDs generated when opening the editor prevent a retry after a lost response from creating a second record.
- Legacy folder documents remain in `storageRecords` and are edited in place. New records keep legacy disk/path/location/parent fields for existing mobile readers. Disk name/drive aliases retain the legacy association after renaming a disk. An explicit disk ID takes precedence over legacy name matching.
- Archiving preserves history and counts retained physical data toward disk usage. Archived disks reject additions/moves from other disks. There is no physical delete action. Unknown legacy sizes are visibly flagged and free space is labeled an estimate until those sizes are entered.
- Logical metadata only: no computer directories are created and no physical files are moved, deleted or scanned. Modal copy explains this.
- Failed saves keep the open draft with an inline retryable error. Load failures have Retry. Forms have labeled fields, modal keyboard focus containment, Escape-to-close when idle, disabled save while submitting, responsive grids and wrapping paths/labels.
- Legacy `/api/admin/storage-records` GET remains. POST/PATCH return authenticated `410` responses directing old clients to refresh and use the register, closing the old server-side bypass of capacity checks.

## Verification

- Existing saved library tests were retained rather than reimplemented.
- New API tests were observed failing before the endpoint existed; the legacy endpoint bypass regression separately failed with `200 !== 410` before the old writer was retired.
- `node --test admin/tests/disk-storage.test.cjs admin/tests/disk-storage-api.test.cjs`: **14 tests passed**, 0 failures.
- Tests cover admin enforcement on reads/writes, cross-origin rejection, invalid IDs and GB, missing booking/function references, serialized competing additions, retrying a stable ID, duplicate paths including slash/case normalization, capacity shrink/edit accounting, legacy migration in place, rename preservation, archive accounting/restrictions, duplicate disk identity, booking/function choices and the retired writer.
- `node --test admin/tests/*.test.cjs`: **148 passed, 2 skipped**, 0 failures (150 total). Skips are pre-existing emulator-gated suites; this does not claim emulator rules execution.
- `npx --prefix admin tsc --noEmit -p admin/tsconfig.json`: **passed** after parallel owners resolved their transient crew/quote errors.
- Scoped `git diff --check`: passed for modified tracked storage page/panel/legacy API files.
- `VERIFY_URL=http://localhost:3100 node admin/scripts/verify-disk-storage.cjs`: page/editor fit 320, 390, 768 and 1440px with long disk/folder strings and no document overflow; closing the editor restores opener focus; failed save preserves the draft; retry retains UUID and nested function link; search filters; legacy edits retain their document ID; archived records become visible; disk capacity accepts three decimals; Gear & kits remains reachable; load failure retries successfully. Four saves were intercepted, zero live data writes, zero uncaught page errors. Screenshots and machine-readable results are in `output/disk-storage-2026-10-29/`.
- Browser interaction testing exposed select-label association and opener-focus restoration issues. Both were corrected; the focus check was observed failing before the restoration fix.
- React best practices checklist applied to changed TSX surfaces: shared query cache, parallel independent API reads, explicit loading/error states, derived display state, labels and keyboard handling.

## Integration contract and limits

- Root must deploy the coordinated `storageRecords` browser-write denial; `storageDisks` and `storageRegistry` are server-only and can use default deny. New route uses `verifyAdmin` (current role/active profile), independent of browser Firebase session restoration.
- API request: `POST /api/admin/disk-storage` with `{ kind: 'disk' | 'folder', data: { id, ...fields } }`. Reads return `{ disks, records, targets }`; all successful writes return `{ success: true, id }`.
- No shared type definitions, mobile writers, real customer records, live test writes, deployment or commits were changed/performed by this worker.
- Transaction behavior is exercised with a serialized in-memory Firestore adapter, not a live/emulator concurrency test. The production conflict guard is the shared transactional document.
- Browser verification uses `admin/scripts/verify-disk-storage.cjs` against the coordinator's local dev server. Existing admin authentication is used to render the dashboard; storage data is fictional and all browser API writes are intercepted. No real storage/booking writes occur.
- Disk metadata changes resolve immediately in the admin workspace. Existing mobile readers consume the denormalized label/location stored on each `storageRecords` document, so those fields refresh when the folder is saved. This avoids an unbounded fan-out write on every disk rename; the coordinator is reviewing that compatibility tradeoff.
- Register reads and write validation scan current disk/folder collections, and the picker loads bookings/weddings/functions. This avoids silently truncating usage or omitting legacy data, but may need indexed/paginated accounting if studio volume becomes large. No scalability benchmark is claimed.

## Rulings

- Keep archived folder GB in usage: archive is a historical label and does not establish that physical disk bytes were removed. Admin can correct a size after physical data changes.
- Retain disk aliases instead of copying/updating all legacy folder records on every disk rename: usage remains stable while existing document IDs and mobile compatibility are preserved. Old name/drive combinations remain reserved to that disk to prevent ambiguous legacy matching.
- Retire the previous API writer while retaining reads: leaving it writable would invalidate transactional duplicate/capacity guarantees even after browser rules are tightened.
