# Studio operations verification — 29 October 2026

Implemented locally against Task 2 of `docs/superpowers/plans/2026-10-28-client-changes.md` and `docs/client-changes-2026-10-28.md`. Existing partial operations files were inspected and completed in place.

## Delivered

- Admin `/operations` has a project selector, freelancer agreed fees, salary months with project allocations, general expenses and internal travel costs with a separate fixed client-billable tracking amount. Costs retain agreed amount, individual payments, remaining due, recording time and reference/note history.
- Per-project summary separates current quoted revenue, client money received, client outstanding, committed costs, paid costs, costs due, estimated profit and project cash balance. Billable travel is a tracking figure and does not silently increase the quotation or revenue; the screen explains that the actual customer quote must include the charge. Studio overhead and unallocated salary remain outside project profit.
- Salary is one obligation per team member/calendar month, stored under a deterministic key. Allocations distribute that obligation rather than creating extra costs. Payments are allocated proportionally with exact integer arithmetic, rounded down to paise; the screen explains this rounding. The ledger shows allocation details and salary member/month.
- Cost creation and payments use Firestore transactions and stable request/payment IDs. An identical retry does not create another entry. Changed requests using the same reference fail, as do duplicate salary periods, allocations beyond the salary, overpayments, missing projects and foreign function IDs. Payment history is append-only, with a 200-entry bound per obligation.
- The saved page initially rejected every cost because the optional travel amount used a positive-only parser on zero. It now has a separate optional-money parser, retaining positive-only payment entry. Regression observed RED then GREEN.
- Admin attendance shows current clock-in/out and up to 30 recent shifts per member; leave requests have explicit approve/reject actions and retain decision metadata. Repeating the same decision is safe, while a conflicting later decision fails.
- New `mobile/components/CrewAttendance.tsx` is included in photographer/lead/videographer/editor home branches, including loading and job-query failure states. It has clock-in/out, a modal with recent shifts, date/reason leave submission and request status, loading/retry/error states and drafts retained on failed submission. Clock-in/out is explicitly separate from account sign-in.
- `/api/fn/studioAttendance` is a separate crew-only endpoint. It derives the owner UID from verified authentication, uses strict input schemas, returns only that member's state/shifts/leaves and never returns payroll/costs. Archived/inactive users cannot use it. Duplicate request IDs are transactionally remembered, so retrying a completed clock action does not create another shift.
- Crew `/photographers` now edits name, phone, primary crew role and additional assignment capabilities. Sign-in email is displayed read-only. Promotions to lead automatically preserve the former shooting/editing capability. Role filters/counts include capabilities, so a promoted photographer remains visible in the photographer roster.
- Archive/restore uses `isActive` on the existing UID. It preserves old assignment, salary and payment references and does not delete user records. The UI explains the effect and provides inline mutation errors. Editor modals scroll at short heights, trap keyboard focus, support Escape and restore focus after closing.
- Financial GET is admin-only and financial POST uses the current-profile role/active checks in `defineFn`. Crew edits and financial writes reject cross-origin browser requests. New collections have no direct browser read/write grants and remain behind Admin SDK endpoints under the existing default-deny rules.

## Verification

- New pure-library regression tests were observed RED for optional zero parsing, changed create requests, project cash summary and invalid project/function pairing, then GREEN after fixes. New crew API tests were observed RED for editing/promotion and origin/role validation, then GREEN.
- `node --test admin/tests/studio-operations.test.cjs admin/tests/studio-crew.test.cjs admin/tests/studio-operations-api.test.cjs`: **23 passed**, 0 failures.
- API tests execute the production routes and actual `defineFn` auth/validation wrapper against a serialized in-memory Firestore adapter. They cover unauthenticated/customer/crew denial of financial data; inactive attendance denial; self-only attendance and leave; strict rejection of injected owner fields; duplicate/repeated clock actions; leave dates/approval retries; salary uniqueness; target references; create/payment retry behavior; competing payment limits; admin shift history and cross-origin writes.
- `node --experimental-strip-types --test admin/tests/*.test.mjs admin/tests/*.test.cjs`: **169 passed, 2 skipped**, 0 failures (171 total at this worker's run). Skips are the existing emulator-gated suites, not claimed emulator verification.
- `node --test mobile/tests/*.test.cjs`: **21 passed**, 0 failures.
- `./admin/node_modules/.bin/tsc --noEmit --project admin/tsconfig.json`: **passed** on final worker check.
- `./mobile/node_modules/.bin/tsc --noEmit --project mobile/tsconfig.json`: **passed**.
- Scoped `git diff --check` on modified tracked operations/crew/attendance-integration files: **passed**.
- React best-practices checklist applied: independent server reads run in parallel, projected financial fields avoid loading unrelated project payloads, React Query deduplicates/caches self/admin requests, hooks remain unconditional, display totals derive from source state, forms have labels and mutation errors, and modals handle keyboard and constrained heights.

## Interfaces and root integration

- Admin entry points: `/operations` or `/operations?parentType=wedding&parentId=<id>` / `/operations?parentType=booking&parentId=<id>`. Parent query is read on mount and preselects the project; the coordinator owns shell navigation and wedding/booking links.
- `GET /api/admin/studio-operations` returns `{costs, attendance, leaves, bookings, weddings, members, installments}`. Project/installment queries select only summary-relevant fields and do not apply the legacy list-loader caps, avoiding silently incomplete payment totals. Attendance rows include `shifts` (most recent 30).
- `POST /api/admin/studio-operations`: `{action:'create',cost:{id,kind,description,amountPaise,parentType?,parentId?,functionId?,personId?,personName?,period?,allocations?,billablePaise?}}`; `{action:'pay',id,payment:{id,amountPaise,note?}}`; or `{action:'leaveDecision',id,status:'approved'|'rejected'}`.
- `POST /api/fn/studioAttendance`: `{action:'list'}`; `{action:'in'|'out',requestId}`; or `{action:'leave',requestId,start:'YYYY-MM-DD',end:'YYYY-MM-DD',reason}`. No owner/person/UID parameter is accepted. Successful mutations return `{success:true}`.
- `PATCH /api/admin/crew` accepts `{uid,name?,phone?,role?,capabilities?,isActive?}`. Roles/capabilities are restricted to `team_lead`, `photographer`, `videographer`, `editor`; there is no admin promotion path.
- `admin/lib/admin-list-data.ts` has one additive `capabilities` projection in `loadCrew`; preserve it when integrating. The shoot owner adds shared optional UserDocument capabilities and matching primary-role-or-capability checks in assignment paths; that integration is coordinated separately.
- Independent storage: `studioCosts`, `studioAttendance/{uid}` plus `shifts` and `requests` subcollections, and `studioLeaves`. Existing customer revenue/payment records are read for summaries and are not overwritten by these operations.

## Boundaries and remaining checks

- No live test writes, client notifications, deployment, data reset, account deletion or commits were performed.
- Browser/responsive UI checks and native bundling are assigned to the integration coordinator. Specifically exercise `/operations` at 320px with long project/member labels, successful and failed cost/payment drafts, salary allocations, attendance history/decisions, `/photographers` editing/promotion/archive/restore and the mobile attendance modal. Use fictional fixtures and intercepted writes.
- Transaction tests use a serialized in-memory adapter, not the Firestore emulator or a production concurrency test. Real Firestore transactions provide the conflict/retry boundary.
- Financial obligations/payments are append-only in this increment; there is no destructive ledger removal or automatic payment verification. Salary allocation rounding and unallocated overhead mean the displayed project cash balance is a project accounting view rather than a bank balance. Attendance is limited to the latest 30 shifts in the UI; older shifts remain stored.
- Email/password changes, statutory payroll deductions, bank settlement, paid-leave balances and automated quote travel insertion are outside this implementation. Billable travel is manually included in the existing quotation workflow; its separate tracking amount is never counted twice as revenue.

## Integrated review fix — mixed editor/shooting capabilities

The integrated reviewer identified that assignment eligibility now allows editors with photography/videography/lead capability, while the mobile home/history still branched exclusively on the primary `editor` role. Verified the mismatch and fixed the mobile surfaces instead of restricting valid role combinations.

- Added `mobile/lib/crew-capabilities.ts` to derive edit and shoot work independently from the primary role plus optional capabilities.
- Home enables/refetches both edit and shooting queries for editors with photographer/videographer/team-lead capability. The shoot list includes an edit queue section with active edit cards, its own loading/retry/empty states and a completed-edits link. Pure editors keep their existing full queue. Photographers with editor capability also see edits. Returning to the home screen or pulling to refresh refreshes both sets of work.
- History fetches completed edit assignments and shoot history in parallel according to capabilities, merges them chronologically and prefixes edit IDs to prevent collisions in the combined list. The history screen includes capabilities in its query key and passes them to the loader.
- `mobile/tests/crew-capabilities.test.cjs` exercises the production home component with mocked native UI/hooks and the production history loader with fictional Firestore data. Four mixed-role cases failed before the fix; the existing pure-editor test stayed green. Expanded final coverage checks all three shooting capabilities, reverse photographer/editor combination, enabled queries, visible edit and shoot sections, focus refreshes, pure-editor compatibility, history filtering/order/links and distinct combined IDs.
- `node --test mobile/tests/crew-capabilities.test.cjs`: **7 passed**, 0 failures.
- `node --test mobile/tests/*.test.cjs`: **28 passed**, 0 failures.
- `./mobile/node_modules/.bin/tsc --noEmit --project mobile/tsconfig.json`: **passed** after the fix.
- Scoped `git diff --check` for mobile home/history files: **passed**.
- New helper/native imports require the coordinator's final native export to be rerun after this fix. No customer-home, shoot quotation, send/accept route or other agent-owned files were edited.
