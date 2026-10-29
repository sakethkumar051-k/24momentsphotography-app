# Client Changes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Extend the current photography studio app with the client's requested shoot, operations and usability changes.
**Architecture:** Preserve Next.js/Expo/Firebase and existing records; add optional fields and protected server endpoints. Independent subsystem work can use the dispatching-parallel-agents skill with exclusive file ownership; shared integration remains with the coordinator.
**Tech Stack:** Next.js 15, React 19, Expo 54, TypeScript, Firestore, existing Zod and React Query.
**Spec:** `docs/client-changes-2026-10-28.md` (source matrix and user decisions).

## Global Constraints

- User explicitly said “Proceed with best judgment”; do not add approval checkpoints for reversible implementation choices.
- Keep gold/black identity and all existing working features and record compatibility.
- No payment gateway, QR checkout, UPI links, SDK or automatic settlement. UPI ID is text only.
- Disk management is admin website only; implement logical folder tracking and GB capacity accounting, not arbitrary filesystem access.
- No live test writes, customer notifications, deployment, data reset, or invented owner biography/UPI ID.
- Scope tests to real validation, state, math and permission behavior. Full final preflight and UI checks required.

## Review Focus

1. Old records lacking new fields must render without data loss or invented charges.
2. Customer/crew permissions must not expose internal costs or other members' salary/attendance.
3. Quantity/rate calculations must use integer paise and avoid duplicate costs or travel revenue.
4. Concurrent payments/attendance/record updates must not overwrite or double-count settled records.
5. Empty, failed, long-name and narrow-screen states must remain understandable and actionable.

### Task 1: Shoot catalogue, quantities and commercial clarity

**Files:** admin/mobile types and catalogue modules; customer booking/wedding inquiry; admin new-job/wedding-event handlers; admin wedding and booking views; relevant quotation/customer summaries. Own these surfaces exclusively.
**Interfaces:** Optional `serviceRequirements` maps and `coverageSide` on function records; default missing maps to no requested quantities, not a price. Preserve all existing type values. Shared service names and exact catalogue are in the spec matrix.
- [x] Add tests for supported event/service presets, nonnegative bounded integer quantities, side values and legacy compatibility; observe failures.
- [x] Add per-function quantity controls (+/- and editable values), side selection and Other labels; persist through validation and roundtrip reads on web/mobile.
- [x] Make quote preview visible in overview, retaining sent/accepted status and version; distinguish enquiries/leads from confirmed bookings; keep booking submission distinct from confirmation.
- [x] Add client support for quotation help through existing HelpCard.
- [x] Run targeted tests and relevant type checks; report exact evidence and unresolved gaps.

### Task 2: Team, attendance, freelancer/salary costs and travel/profit

**Files:** new `admin/lib/studio-operations.ts`, protected `/api/admin/studio-operations`, `/operations` admin page, new component(s); crew API/page. Mobile crew attendance UI may be a new component included in crew home. Do not edit wedding/booking pages, storage page, shared types or dashboard shell.
**Interfaces:** New independent operations types. Costs link `parentType/parentId` and optional function/person; integer paise; ledger entries separate obligation and paid amount. GET is admin-only except explicitly scoped self-service attendance/leave endpoint. Root integrates navigation and per-wedding entry points.
- [x] Write failing behavioral tests for cost aggregation, unpaid obligations vs cash, salary allocation, travel billable vs cost, role/owner scope and duplicate attendance/payment handling.
- [x] Implement a usable admin workspace for freelancer agreed fees/payment entries, salary periods/payment entries, expenses including travel, project profitability, attendance and leave approval. Expose team self clock-in/out and leave requests through a separately scoped path/component.
- [x] Implement crew editing and archive/remove behavior preserving references; promotion to team lead retains photographer capability in relevant assignment paths. No destructive deletion of used user records.
- [x] Run tests/type checks and report exact files, interfaces and any integration required.

### Task 3: Admin disks, folders and GB

**Files:** admin storage page, StorageRecordPanel, new disk/folder library and protected APIs/tests. Avoid shared types: extend locally or create dedicated storage module types.
**Interfaces:** Logical disks with capacity GB, folder records tied to existing booking/function targets, data size GB; derive used/free from folder records without duplicating legacy records.
- [x] Write failing tests for duplicate folders, invalid/negative sizes, capacity limits, safe target references and legacy records.
- [x] Add create/edit disk and folder forms, searchable linked project/function folders, capacity/usage summaries and clear metadata-only labels. Preserve existing gear/storage functionality.
- [x] Ensure error/retry, draft preservation, role enforcement, archive behavior and responsive layout.
- [x] Run targeted tests and admin typecheck; report exact evidence.

### Task 4: Root integration, identity and usable entry points

**Files:** dashboard shell/home, customer home, studio settings/save handler, branding assets/metadata, operations entry points and integration tests/docs.
- [x] Plain-text UPI setting and customer display, route validation and legacy-client preservation; 113 admin + 21 mobile tests pass.
- [x] Add role-appropriate shortcuts and link new admin workspaces; surface owner introduction from editable settings with no invented biography.
- [x] Reuse studio logo for favicon/tab icon and top identity.
- [x] Inspect real loading/query bottlenecks and improve observed issues without changing products/hosting on assumption.
- [x] Integrate subsystem contracts and run `./scripts/preflight.sh --fast`, production admin build where feasible, responsive browser checks using intercepted writes and native bundle checks.
- [x] Fresh review of integrated change; fix important findings and update source matrix with actual completion and remaining limits.

## Execution record

- Baseline 110 admin tests, 21 mobile tests, three type checks pass.
- UPI text addition: 3 tests observed RED then GREEN; all 113 admin/21 mobile tests and type checks pass. Independent scoped review found no actionable issues.
- Ruling: work in the existing checkout, preserving unrelated untracked artifacts; no destructive cleanup or automatic commit of user files.
- Ruling: use independent domain agents under dispatching-parallel-agents, with exclusive paths; root handles shared integration. No agent may spawn further agents.

- Final integration: 180 admin/28 mobile tests; both emulator suites; all three type checks; optimized web build; Android/iOS JS exports; responsive/intercepted browser workflows passed. See docs/qa/2026-10-29-client-changes.md.
- Review findings fixed: booking storage migration; quote send/accept version races; mixed-role mobile job visibility.
- Ruling: logical disk register rather than filesystem creation, and team archive rather than destructive deletion — matches authorized best judgment and preserves history.
- Ruling: keep edits in current workspace for review; no commit, push, deployment or production rules update. Release sequencing and physical-device checks documented.
