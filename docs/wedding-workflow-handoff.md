# Wedding and team workflow handoff

## Product inventory

The existing stack is Next.js 14 for the studio website, Expo 54 / React Native for Android and iOS, and Firebase Auth, Firestore, Storage, Messaging, and server routes. The established gold `#C9A84C` and black `#0A0A0B` palette remains the design system. No collection was reset and no schema migration is required by this change.

| Surface | Existing capabilities retained |
| --- | --- |
| Studio website | Daily dashboard, guided new booking/wedding, standalone bookings, wedding workspace with functions/team/assignments, quote, advance/installments, conversation, delivery, customers, team, packages, calendar, storage/equipment, reports, settings |
| Mobile studio admin | Home, live work, jobs, wedding/booking detail, named work assignment, crew, finance, calendar, storage, alerts, profile |
| Mobile crew | Assigned booking/wedding jobs, My Work, status updates, work logs/GPS for supported jobs, event chat, history, certificates, alerts, profile |
| Mobile customer | Booking and wedding inquiries, own jobs, quote/advance/payment flows, change requests, conversation, released media, alerts, profile |

## Role and data flow

| Role | May see | May change |
| --- | --- | --- |
| Active studio admin | All studio jobs, functions, assignments, finance, team, delivery and settings | Create/edit jobs and functions, manage crew/assignments, payments and delivery through existing admin routes |
| Active team lead, photographer, videographer or editor | Own assignments; rostered or assignment-granted event details; role-appropriate job information | Own assignment status through the authenticated route; own work logs; rostered event progress and chat where allowed |
| Active customer | Own bookings and weddings, own conversations, released deliveries | Submit inquiries and permitted change/payment actions |
| Disabled or demoted account | No privileged studio/crew access from an old custom claim | No privileged writes |

Studio admin creates a wedding or booking, then saves functions and a roster. `upsertWorkAssignment` records a named task and grants an event assignee event access. The team app reads the assignee's Firestore work list. `setWorkAssignmentStatus` commits a permitted status change transactionally; the studio assignment panel reloads through the verified admin session and mobile admin live views read the updated assignment. Crew work logs remain separate records. Quote, payment, event progress, assignment progress, and delivery are separate states; the wedding overview now reports them separately and suggests a contextual next action.

## Simplified journeys

1. Studio: **Home → Weddings → open a wedding → Events** to add functions, dates, locations and teams. The overview shows the next outstanding action. Use an expanded function to add a specific crew assignment, chat, storage or delivery record. Use **Price quote** and **Payments** for the commercial flow.
2. Team: **Work → Active** for current tasks and their next step; use **Start**, **Done**, **Blocked**, **Log work**, or **Crew chat** as applicable. Completed work stays in **Completed**. A failed load shows Retry, and a failed save leaves the form values available.
3. Mobile admin: **Assign work** chooses a named booking or wedding and then a named function. The save request retains one request ID across retries, preventing duplicate assignments.

## Issue checklist

| Severity | Workflow / issue | Status and evidence |
| --- | --- | --- |
| Critical | Old admin claim remained privileged after role change/deactivation; one existing admin profile has no `isActive` field | Fixed in server session/function role resolution, Firestore role helpers and mobile login. Missing legacy flag remains active; explicit `false` disables the account. Server tests and a Firestore emulator role test pass. |
| High | Crew could directly mutate assignment fields beyond status | Firestore client update now reserved for admin; crew status route checks current role and assignment ownership. |
| High | Retried/concurrent assignment create and Done taps could duplicate work/notifications | Transactional create/status and stable request ID; concurrency tests pass. |
| High | Admin assignment panel depended on browser Firebase auth and failures looked empty | Session-backed list, explicit error/Retry, and load after writes; route tests and browser read-only checks pass. |
| High | Mobile admin required raw database IDs | Named project/function choices, search, selected state and load errors implemented; native device validation pending. |
| Medium | Wedding overview suggested quote/advance actions without considering functions and delivery | Contextual function/crew/delivery/payment summary and next action; pure workflow cases and browser inspection pass. |
| Medium | Assignment and job work-log sheets could be covered by small screens or keyboard | Bounded scrolling sheets and keyboard avoidance implemented; physical Android validation pending. |
| Medium | Existing event grants in `assignedCrewUids` can outlive reassignment/deletion | Open: this field also grants conversation access, so removing historical entries needs a deliberate ownership/migration rule. |
| Medium | Mobile storage checkout still accepts a parent note/ID | Open: a named parent picker would remove another technical field from the admin app. |
| High | Native Android device checks | Open: no Android SDK or connected device on this host. Android JS bundle exports, but 320–412 pixel device, keyboard, system bars and orientation still need native inspection. |

## Local verification and run commands

From the repository root: `./scripts/preflight.sh --fast` for existing admin/mobile type checks and admin tests. Run mobile workflow cases with `node --test mobile/tests/*.test.cjs`. Start the website with `cd admin && npm run dev -- -p 3100`; start the mobile app with `cd mobile && npx expo start`. Use the existing local `.env.local` / Expo environment configuration. No new secret or database migration is needed. `VERIFY_ONLY=1 VERIFY_URL=http://localhost:3100 node admin/scripts/verify-redesign.cjs` exercises read-only web flows and intercepts saves. `VERIFY_ASSIGNMENTS=1 VERIFY_URL=http://localhost:3100 node admin/scripts/verify-redesign.cjs` inspects the wedding assignment UI at 320, 360, 390, 412, and 768 pixels without writing to the database. For permission rules, start a Firestore emulator under a `demo-` project ID and run `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --test admin/tests/firestore-rules.test.cjs` after `npm ci` in `admin/`. The test seeds only emulator fixtures and clears them afterward.

Production deployment and live database changes were intentionally not performed during verification. The rule change passed local emulator scenarios; verify again in controlled staging before production deployment.
