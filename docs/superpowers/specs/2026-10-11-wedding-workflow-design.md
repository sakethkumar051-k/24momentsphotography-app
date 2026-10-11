# Wedding and team workflow reliability

## Intent and constraints
The owner needs understandable daily actions and the team needs clear assignments with reliable saves. Keep Next.js 14, Expo 54/React Native, Firebase, existing data contracts, gold #C9A84C and black #0A0A0B. Preserve standalone bookings, wedding events, quotations, cash records, installments, tasks, media delivery, storage, equipment, conversations and customer views. No production deployment, customer notifications from verification, destructive database operations or real test records.

## Design
Keep the wedding workspace as the organizing unit. Show commercial, payment, event/crew, assignment and delivery states separately. Derive contextual next actions from existing records; do not force a linear lifecycle. Keep existing tabs accessible and use plain action labels. Admin assignment reads use the verified server session, matching event reads. Loading failures remain errors with Retry, never empty success states. Forms preserve drafts on failure, use bounded scrolling dialogs, and guard duplicate submissions.

Team work is grouped into actionable current/upcoming work and completed history. Each task retains named project context, date, role and permitted actions. Mobile assignment creation chooses named bookings/functions instead of IDs. Shared controls wrap long text, respect safe areas and support keyboard-safe scrolling. Backend assignment create/status writes are transactional and idempotent; current active roles and ownership govern access. Firestore clients cannot bypass status authorization.

## Verification
Baseline: 44 unit tests and both application type checks pass; existing read-only browser journey passes at desktop/390px. New route tests cover validation, inactive/wrong-role callers, idempotency, reassignment and failure boundaries. Firestore emulator tests exercise actual read/write rules with isolated fictional fixtures. Browser checks use read-only live data and intercepted writes; no real database writes. Responsive checks cover 320/360/390/412px and tablet. Native Android verification requires installed SDK/emulator; report absence explicitly.
