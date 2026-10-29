# Integrated client changes review

Reviewed 29 October 2026 against `tmp/client-changes-review.patch`, the requirements matrix, implementation plan, and the subsequent `mobile/hooks/useCustomerSummary.ts` concurrency change. This was a read-only source review apart from this report. Existing passing targeted tests were not rerun. No live writes, deployment, customer notification, or external calls were performed.

## Actionable findings

### [P1] Route the remaining booking storage form through the disk register

**Location:** `firestore.rules:320` (new write denial); affected caller `admin/app/(dashboard)/bookings/page.tsx:1007`, rendered from `:1573` onward.

The new rule deliberately rejects every direct `storageRecords` write, but the booking detail's Deliverables → Storage Record → Add Storage Record form still calls `addDoc(collection(clientDb, 'storageRecords'), ...)`. Consequently, an admin can fill the existing form and click Save Record, but every attempt now fails with permission denied. This is an existing working entry point broken by the new rule and also leaves booking details without the new capacity/GB checks.

Replace this legacy form and its direct-write handler with the transactional `StorageRecordPanel`/`DiskStorageWorkspace` using the booking target, as already done for wedding functions. Keep the direct-write denial. Verify the actual booking-deliverables entry point reaches `/api/admin/disk-storage` and can display/edit multiple linked folders.

### [P1] Protect accepted quote versions with transactional send and accept

**Location:** `admin/app/api/fn/sendQuotation/route.ts:54-65`; mirrored behavior in `functions/src/weddings/sendQuotation.ts:77-90`. Acceptance counterpart: `admin/app/api/fn/acceptQuotation/route.ts:17-36` and its callable equivalent.

The new snapshot is written using a batch after reading the wedding and asynchronously reading each event. If a customer accepts the current quote during those reads, the batch overwrites the accepted quote's amount, line items, status, and version, while retaining its old `acceptedAt`. Conversely, acceptance currently carries only a wedding ID, so an admin can replace the quote after the customer's screen loaded and the customer can accept a version they never reviewed. This underlying read-then-write race predates the snapshot addition, but it prevents the changed quote flow from meeting the explicit accepted-terms-stability requirement.

A fresh isolated in-memory execution of the actual Next send handler reproduced the first sequence: start from sent v1/10000 paise, pause event reads, accept v1, resume sending v2/15000 paise. The final record became `quotation_sent`, v2, 15000 paise, with v1's `acceptedAt` still set. No real Firebase calls were made.

Make both send and acceptance transactional, recheck the allowed status inside each transaction, and have acceptance compare the version shown to the customer. Preserve the callable implementation's contract too. Test both interleavings and competing sends so accepted line-item/quantity snapshots and monotonically increasing versions remain consistent.

### [P2] Include shooting jobs for editors given shooting capabilities

**Location:** `admin/app/api/fn/updateBooking/route.ts:45` and `admin/app/api/fn/assignTeam/route.ts:27` (new capability-based eligibility); affected mobile consumers `mobile/app/(photographer)/index.tsx:153`, `:194`, `:200`, `:236` and `mobile/lib/crew-history.ts:12`.

The team editor offers photographer, videographer, and team-lead capabilities to a member whose primary role is `editor`. The admin roster selectors include these people, and the changed server routes successfully assign them shooting work. However, mobile Jobs branches solely on the primary editor role: it disables booking and wedding-event queries and returns the editing queue. Completed job history likewise returns only editing tasks. A normally configured editor + photographer can therefore be assigned a shoot that never appears in their Jobs or subsequent shooting history.

Allow the editor screen/history to include assigned shooting work when those capabilities are present, or restrict unsupported capability combinations in both the form and server validation. Verify the editor + photographer round trip, in addition to the photographer → lead promotion already covered.

## Other review conclusions

- New finance and attendance data use separate collections with default-deny direct rules, admin-only finance handlers, and self-only attendance handlers. No internal cost rows were found in customer payloads.
- Cost/payment and attendance request retries use stable IDs and transactional state updates. Travel revenue is tracked separately and is not automatically added twice; salary allocations distribute one obligation.
- Disk writes serialize capacity checks with a shared transaction lock. Legacy disk labels remain attached across renames, unknown GB is identified, and archiving retains usage.
- Optional quantities preserve records lacking the new fields. Wedding quote labels freeze requested quantities and coverage at send time. Customer event reads are allowed before the advance, so the parent `requestedEvents` fallback does not cause stale normal customer summaries after admin editing.
- Mobile enquiry submission matches the new `submitWeddingInquiry` schema and retries reuse the same request ID. The customer summary hook's additional parallelism preserves result semantics.
- UPI remains selectable text without a payment link, QR, gateway, or settlement mutation.

The coordinator is independently running final preflight, production build, browser checks, and native bundle verification. This review does not substitute for those checks.

## Resolution recorded by the coordinator

All three actionable findings above have been fixed. Booking details now use StorageRecordPanel and its captured browser API save passes after an observed failure on the old form. Both quote send/accept implementations now transact and acceptance carries the viewed version; eight new race/version/retry cases pass. Mixed editor/shooting work surfaces and history now follow supported capabilities; seven regression cases pass. Final combined checks passed: 180 admin tests, 28 mobile tests, two separately executed emulator suites, three TypeScript projects, production web build and both mobile platform exports. See `2026-10-29-client-changes.md` for evidence and practical release limits. This resolution note is integration/test evidence, not a claim of a second independent review.
