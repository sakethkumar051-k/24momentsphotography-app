# Shoot flows verification — 29 October 2026

Task 1 of `docs/superpowers/plans/2026-10-28-client-changes.md`; exact presets from `docs/client-changes-2026-10-28.md`.

## Implemented

- Matched admin/mobile catalogues cover all specified wedding functions and standalone shoots while retaining portrait, generic event and post-wedding. Photography, Videography, Cinematic, Candid, Drone, LED, Live and Album remain distinct. Each requested service accepts integers 0–99, starts at zero and does not infer prices.
- Admin new-job creation, standalone booking overview editing, wedding function creation/editing and mobile enquiry forms expose per-service quantity controls. Wedding functions retain optional bride/groom/both coverage; Other accepts a custom name. Summaries show requests separately from commercial prices.
- New admin bookings remain pending enquiries; weddings remain inquiries. Admin wedding list groups Leads/enquiries separately from Confirmed bookings. Customer booking and wedding lists distinguish enquiries and confirmed work. Submission success explicitly awaits studio confirmation.
- Plain-text studio UPI details are also visible in the wedding advance-request card before payment unlocks the dashboard; existing payment state and manual verification are preserved.
- Booking and wedding admin overviews include a quote preview with saved status/version, line items, amount and notes. Customer accepted wedding quotes remain visible after crew unlock; accepted quotation editing is read-only, retaining the existing discount panel. Existing quotation HelpCard contacts are reused.
- Wedding quote sending freezes canonical function labels, requested quantities and side into `quotation.lineItems`. Duplicate/missing functions, non-integer/negative prices and mismatched totals are rejected. Optional `travelAmount` (integer paise, default zero) becomes one Travel line, counted once in the contract total. Standalone quote editing includes a dedicated Add client travel charge action using existing line items. Operations travel cost/memo remains separate.
- Assignment selectors and admin booking/side-assignment endpoints accept an active person's primary role or matching capability. Shared user types carry optional capabilities. Cloud wedding assignment and quotation implementations mirror the server contracts. Capabilities supplement access roles and do not grant admin access.
- Mobile wedding submission now uses root-owned `submitWeddingInquiry` instead of direct writes, preserving a stable request identifier on retries. Root validates and persists the parent and events atomically, avoiding the Firestore rule expression ceiling for 15 functions × 8 services.

## Verification evidence

Observed RED→GREEN in this continuation:

1. Promoted team lead with photographer capability was rejected; now accepted, while an inactive lead remains rejected.
2. Unnamed Other bookings/functions were accepted; creation now requires a name, and older edits preserve existing custom names.
3. Wedding quote lacked immutable function/service line items and accepted mismatched/duplicate/missing function inputs; snapshots and validation now pass.
4. Admin could not revise standalone booking service requests; validated admin-only editing now works without changing an accepted quote. Crew edits and out-of-range quantities are rejected.
5. Wedding travel charge had no contract line; explicit Travel snapshot and event-plus-travel total now pass.

Targeted catalogue/new-job/new-job API/wedding-event/crew-assignment/wedding-quotation/booking notification suites: 53 tests passed. All three TypeScript projects passed during this task; latest admin/functions checks also passed after booking editing/travel changes. Mobile suite: 21 passed. `git diff --check` passed.

A full admin suite run during concurrent integration found only the root-owned all-15-functions test's unnamed Other fixture; this was reported and root corrected it. Final full preflight, emulator rule tests, production build and responsive browser verification are coordinator-owned and must be reported from their actual results.

## Compatibility decisions and limits

- Missing legacy request maps remain unspecified; no charges, camera counts or packages are synthesized from the new fields. Legacy two-sided rosters remain intact. Older function-edit clients preserve omitted new fields and saved custom labels.
- A changed requested quantity does not rewrite accepted quotation terms; the saved quote snapshot remains the commercial record.
- Direct client wedding creation now depends on the authenticated server route; root owns its schema, transaction tests and matching rule migration. No live test writes, notifications, deployment or commits were performed.
- This task performed source/API/type verification, not physical-device or native screenshot verification. Coordinator owns browser responsive inspection.

## Integrated review correction: quote send/accept concurrency

The integrated reviewer reproduced a send/accept race: sending read the parent and event snapshots outside its write batch, so a customer could accept v1 before sending overwrote it with sent v2. Both Next.js and cloud wedding quote senders now read the parent and all priced functions in one transaction before updating the parent and event prices. Acceptance uses the same transactional parent record, checks the displayed `expectedVersion`, and performs only the sent→accepted transition. Concurrent/repeated acceptance returns success for the same accepted version without changing later workflow status or producing another admin notice. The mobile wedding screen submits the displayed version and shows the server's actionable stale-version message.

Compatibility ruling: absent `expectedVersion` remains accepted for initial legacy versions 0/1; revised versions require explicit review using an updated client. This deliberately rejects an old client's potentially unseen revised terms. Explicit stale versions always fail, including after another version has been accepted.

Observed eight new deterministic tests fail before implementation and pass afterward, running against both Next and cloud handlers. The transaction fake detects read-revision conflicts and retries optimistically; a controlled delay in the function snapshot read lets acceptance commit first, then proves the sender cannot overwrite it. Tests also cover stale acceptance, concurrent and later acceptance retries, ownership, preserving later active workflow status, one notification, and the legacy compatibility boundary. Existing quote preview fixtures now exercise transaction writes.

Final regression check after the correction: 61 targeted shoot/booking/quotation tests pass; all three TypeScript projects pass; `git diff --check` passes. Notification delivery remains post-commit using the existing helper; retry idempotence prevents duplicate notices but does not add a durable notification outbox. No live writes or deployments were used.
