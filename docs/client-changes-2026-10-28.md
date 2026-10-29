# Client changes: requirements and implementation status

Reviewed 28 October 2026. Initial source-to-code assessment, updated 29 October 2026 with local implementation status. Final evidence and rollout limits are in docs/qa/2026-10-29-client-changes.md.

## Sources and user decisions

- Original App.pdf: WhatsApp document folder `92973A96-7493-494F-ACA1-EBA07CF7ED9F`, six pages.
- Expanded App.pdf: folder `552F89BD-BB35-4814-8DC5-6F222FB272CE`, six pages. Contains the same shoot lists and additional operational requests; use this as the combined brief without dropping older requirements.
- Both PDFs have image-only pages 5–6 listing dashboard, bookings/events, quotations, team, freelancers, salary/payments, attendance/leave, equipment, expenses/profit, clients, shoot reports and settings. These were visually inspected.
- Reference screenshots: RevePod sign-in and Framespik marketing page. These are feature references, not replacement branding or permission to copy their interface.
- User: keep the best existing features and use the references to identify useful gaps.
- User clarification: disk/folder management is for the admin website, intended to ease the owner's work. Actual local filesystem creation is not confirmed.
- User clarification: **no payment gateways; UPI ID as text only**, subject to Apple/Google rules. No Apple Pay, Google Pay or UPI SDK, QR checkout, payment intent or automatic verification.

## Existing foundation to preserve

Next.js 15 admin website, Expo 54 mobile app, Firebase authentication/data, current gold/black identity. Preserve standalone bookings, weddings/functions, bride/groom crew assignments, customer enquiries, quotations, advances/installments, manual payment records, work assignments, conversations, media delivery/photo selection, album lifecycle, equipment, schedules, notifications, certificates and existing role restrictions.

Existing storage records identify disks and folder paths. Existing work logs are job activity records, not a payroll attendance system. Existing finance reporting does not establish complete per-wedding cost accounting. A team member currently has one account role; separate role-capabilities need deliberate handling.

## Request map

| Request | Current evidence / gap | Proposed behavior | Status |
| --- | --- | --- | --- |
| Call team for help creating a quotation | `mobile/components/ui/HelpCard.tsx` already uses configurable studio contacts | Surface contextual quotation help in enquiry and quote screens; reuse contact settings | Implemented locally |
| Any special event / Other | Existing `other` booking/function values | Clear Other label plus custom event name; retain existing custom events | Implemented locally |
| Quote preview in overview | Admin has a separate Price quote tab; customer preview is status-dependent | Read-only line items, amount, notes, version/status in overview; accepted quote remains visible | Implemented locally |
| Disk folders and GB usage | StorageRecordPanel has disk/path/location but no usage | Admin disk register, linked project/function folder records, capacity/used/free GB, search and grouped views | Implemented logical tracking; actual filesystem creation not included |
| Home shortcuts | Dashboards and navigation exist | Role-appropriate New enquiry, Quote, Confirmed bookings, Crew, Payments, Storage actions | Implemented locally |
| Clear leads and confirmed bookings | Inquiry/pending and accepted/advance states exist | Separate views derived from existing states; enquiry is never presented as confirmed just because a form was submitted | Implemented locally |
| Edit/delete team members | Create and activate/deactivate exist | Edit identity and role; archive referenced people to preserve history; clarify true permanent deletion separately | Implemented locally |
| Photographer and lead, “2 roles” | Single-role auth and roster filters | Retain primary access role; support photographer capability for a lead without accidentally granting admin permissions | Implemented using authorized best judgment |
| UPI ID | Payment collection is cash-only; settings lacks UPI field | Optional studio setting and plain selectable text in customer booking/wedding payment details | Implemented locally; verification recorded below |
| Travel billing | No dedicated model identified | Separate client-billable travel line items from internal travel expenses; record quantities/rates or fixed charge | Implemented locally |
| Browser URL/tab logo | Root metadata has no icon configuration | Use existing studio artwork for favicon/app icons | Implemented locally |
| Slow app / concern about free software | Customer summary had sequential independent request groups | Wedding/booking summaries and per-wedding installment/event reads now start concurrently; production latency still requires measurement | Concurrency improved; no general speed claim |
| About myself near top | Studio identity settings exist, no owner bio reviewed | Editable owner introduction and portrait near top of customer-facing home; use supplied factual copy only | Editable introduction implemented; owner supplies factual text |
| Freelancer payment per wedding | Crew assignments exist without complete cost ledger | Agreed fee, paid amount, due amount per person/project/function, with payment history | Implemented locally |
| Team salary payments | No payroll model identified | Salary period, agreed amount, payments and outstanding balance; distinguish salary from freelance fees | Implemented locally |
| Team login/logout and leaves | Authentication and job work logs exist | Treat as attendance clock-in/out plus leave requests/approval; keep account sign-in separate | Implemented using authorized best judgment |
| Savings in each wedding | Revenue/collections exist without complete job costs | Show quoted revenue, received money, unpaid client balance, committed expenses, paid expenses and estimated profit separately | Implemented locally |
| Shoot reports / simple navigation | Existing reports and schedule | Add cost/crew/coverage summaries within existing navigation rather than removing working modules | Implemented locally |

## Shoot catalogue and requirements

Normalize spelling for display without changing the meaning. “+1” means a quantity control for each service, not one overall camera count. Keep zero as unselected. Persist per-function quantities through enquiry, admin editing, quotation preview and customer summary. Do not silently assign extra quantities or prices to existing jobs.

Service names: Photography, Videography, Cinematic, Candid, Drone, LED, Live, Album. Do not treat “Cinematic” as the same service as regular videography. Do not infer pricing from quantity.

| Shoot/function | Side explicitly requested | Services explicitly listed |
| --- | --- | --- |
| Engagement | Bride / Groom / Both | Photography, Videography, Cinematic, Candid, Drone, LED, Live, Album |
| Pre-wedding | Not specified | Cinematic, Candid, Drone, Album |
| Haldi | Bride / Groom | No separate service list supplied |
| Bachelor party / Bride-to-be / Groom-to-be / Other special event | Not specified | No separate service list supplied |
| Mehendi | Not specified | No separate service list supplied |
| Sangeet | Bride / Groom / Both | Photography, Videography, Candid, Cinematic, Album |
| Formalities | Bride / Groom / Both | Photography, Videography, Candid, Album |
| Pre-reception | Not specified | Photography, Videography, Cinematic, Candid, Drone, LED, Live, Album |
| Wedding | Not specified | Photography, Videography, Cinematic, Candid, Drone, LED, Live, Album |
| Vratham | Not specified | Photography, Videography, Cinematic, Candid, Album |
| Reception | Bride / Groom / Both | Photography, Videography, Cinematic, Candid, Drone, LED, Live, Album |
| Birthday pre-shoot | Not applicable | Photography, Videography, Album |
| Birthday shoot | Not applicable | Photography, Videography, Cinematic, Candid, Drone, LED, Live, Album |
| Corporate shoot | Not applicable | Photography, Videography, Cinematic, Candid, Drone, LED, Live |
| Maternity | Not applicable | Photography, Videography |
| Newborn | Not applicable | Photography, Videography |
| Cradle shoot | Not applicable | Photography, Videography, Cinematic, Candid, Drone, LED, Live |

Keep existing portrait, generic event and post-wedding shoot options. For functions with no service list, propose editable service choices starting with zero rather than pretending the brief specifies a package. The old two-sided crew data must remain readable when adding an explicit Both coverage choice.

## Reference findings

[RevePod](https://www.revepod.com/) publicly presents lead-to-project tracking, crew tasks, payment schedules and project profit. Relevant lesson: make the next action and each wedding's commercial/operational status clear. Its marketing claims do not establish functionality in this app.

[Framespik](https://framespik.com/) lists photo selection, storage, team scheduling, client updates, finance tracking, branded experiences, AI photo distribution and 3D albums. Retain this app's existing selection/delivery features. AI face matching, guest QR registration, 3D albums and long-term backup guarantees are separate product work; the user's references alone do not require copying them.

## Implemented approach

Extend the current stack and design in coherent increments. Rebuilding or reskinning around either reference would risk losing working workflows and conflicts with the user's preservation request. Doing cosmetic changes alone would leave the main operational requirements unmet.

1. Enquiry and quote flow: catalogue, per-function quantities/sides, Other naming, quote preview, clear leads/confirmation, contextual support and shortcuts.
2. Admin operations: disk/folder/GB register, team editing and capabilities, freelancer costs, salary payments, attendance/leave and travel billing.
3. Financial summaries: committed versus paid expenses, customer receivables and per-wedding profit without double-counting salary allocations or travel charges.
4. Branding and performance: existing logo icons, supplied owner introduction, measured loading improvements and responsive/native checks.

UPI plain text is an independently specified small change and is implemented first. No gateway or payment-status logic is changed. The actual UPI ID must be entered by the owner; no bank address has been invented.

## UPI policy interpretation

Checked official sources on 28 October 2026: [Apple App Review Guidelines 3.1.3(e)](https://developer.apple.com/app-store/review/guidelines/#goods-and-services-outside-of-the-app) and [Google Play Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en). Physical services delivered outside the app are outside mandatory in-app digital billing. Displaying the studio's UPI ID for an in-person photography booking is consistent with that distinction. This is not store approval, and does not authorize external payment for paid app features or standalone digital subscriptions/content.

## Verification

Baseline `./scripts/preflight.sh --fast`: admin/mobile/functions type checks pass; 110 admin tests and 21 mobile tests pass. Production builds and native-device checks are not part of this fast check.

UPI route tests were observed failing before implementation, then all three passed: trimmed ID persistence; rejecting links/malformed IDs before writes; preserving existing ID for older clients and clearing on explicit blank. Post-change `./scripts/preflight.sh --fast` passes all three type checks, 113 admin tests and 21 mobile tests. `git diff --check` passes. No production deployment or physical-device UI verification has been performed.

For larger changes: verify legacy records still load, quantities survive round trips, accepted quotation terms are stable, restricted crew cannot read other people's payroll, concurrent attendance/payment writes are safe, archive retains history, disk accounting does not double-count folders, and billing/profit calculations separate cash flow from margins. Use fictional/emulator fixtures and intercepted browser writes; do not create live test bookings or send notifications to clients.

## Final integration decisions (29 October 2026)

User authorized “Proceed with best judgment,” then twice requested continuation. All changes stay in the existing repository and design. No extra approval gates are needed for this authorized reversible implementation.

- Customer wedding enquiries now use `submitWeddingInquiry` with validated canonical values and a stable request ID. Customer identity, empty commercial state and crew are derived server-side, and parent/functions/request receipt commit atomically. This avoids the rule-evaluation limit for fifteen functions. Direct customer wedding/event creation is denied by the updated rules.
- Booking details, wedding functions and the storage register now all use the same transactional disk/folder API. The legacy booking storage form was found in independent review and replaced; a real browser regression failed before the fix and passed afterward with a captured API save.
- Wedding quote send/accept mutations are transactional in both API and callable implementations; mobile acceptance supplies the viewed version. Tests cover stale versions and conflicting send/accept operations.
- Editors with shooting capabilities see their shoots and edit work together, including completed history. Regression tests cover each shooting capability and the reverse photographer-plus-editor combination.
- Old records remain readable; new quantity/capability fields are optional. Team removal archives the UID and ledger history. Disk folders are logical records and archived data still occupies capacity.
- Studio owner name/introduction and UPI ID are configurable, blank by default. The owner must enter their actual values in Settings. There is no invented biography, bank address or payment gateway.
- Disk renames/location changes resolve immediately in the admin workspace; legacy denormalized mobile labels may retain their prior value until the corresponding folder record is edited. No unbounded fan-out of storage writes was introduced.
- No live application writes, deployment, production rule update, data reset or commit of unrelated artifacts was performed during verification. Release must coordinate the backend endpoint, updated mobile app and rule changes; older installed app versions using direct wedding creation need an update before stricter rules are deployed.
