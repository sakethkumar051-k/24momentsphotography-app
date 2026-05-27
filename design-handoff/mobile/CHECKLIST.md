# Mobile screens — capture checklist

Take **iPhone screenshots** (Side button + Volume Up) for each item below and save the PNG into this folder using the suggested filename. Keep the same order so the design pass reads as a natural user journey.

> Tip: AirDrop the screenshots from iPhone → Mac → drag into this folder.

---

## A. Auth flow

| File | Screen | How to reach |
|---|---|---|
| `01-auth-entrance.png` | Welcome / entry | Fresh install, tap the app icon |
| `02-auth-login.png` | Login | Tap "Sign in" |
| `03-auth-register.png` | Register | Tap "Create account" from login |

## B. Customer — home + browse

| File | Screen | How to reach |
|---|---|---|
| `10-customer-home.png` | Customer dashboard | Login as a customer account |
| `11-customer-bookings-empty.png` | Bookings list (no bookings) | Bottom-tab → Bookings |
| `12-customer-bookings-list.png` | Bookings list (≥ 1 booking) | Same, with a real booking visible |
| `13-customer-book-step1.png` | Book — service type | Home → "Book a session" |
| `14-customer-book-step2.png` | Book — date/time/cameras | Step 1 → continue |
| `15-customer-book-step3-review.png` | Book — review | Step 2 → continue |
| `16-customer-booking-confirmed.png` | Booking submitted | After tapping Confirm |
| `17-customer-profile.png` | Profile | Bottom-tab → Profile |
| `18-customer-notifications.png` | Notifications inbox | Bell icon |

## C. Customer — booking detail (V2 lifecycle)

Capture each step of the lifecycle on a single booking. Best done in order:

| File | State to set up | Screenshot the result |
|---|---|---|
| `20-booking-detail-locked.png` | Booking is `pending` (no quotation yet) | Should show locked banner |
| `21-booking-detail-quotation-sent.png` | Admin clicked "Send Quotation" | Quotation card appears with "Accept" |
| `22-booking-detail-advance-requested.png` | Customer accepted, admin clicked "Request Advance" | "Pay Advance" CTA visible |
| `23-booking-detail-advance-paid.png` | Customer paid the advance (test gateway / PayU) | Dashboard fully unlocked |
| `24-booking-detail-with-installments.png` | Admin scheduled installments | Installments section visible |
| `25-booking-detail-live-tracking.png` | Admin advanced live-tracking stage | Zomato-style timeline visible |
| `26-booking-detail-album-disk.png` | Admin advanced Album + Disk lifecycle | "POST-EVENT TRACKING" cards |
| `27-booking-detail-deliverables.png` | Admin marked delivery released | Photo grid visible |
| `28-booking-detail-photo-selection.png` | Customer in select-mode for album | Tap "Select for album" |
| `29-booking-detail-feedback.png` | After delivered + feedback form available | Star rating form |

## D. Customer — wedding flow

| File | State | Screenshot |
|---|---|---|
| `40-wedding-inquiry-step1.png` | Wedding inquiry — couple / date | Home → wedding hero |
| `41-wedding-inquiry-step2.png` | Wedding inquiry — events | Step 1 → continue |
| `42-wedding-inquiry-step3.png` | Wedding inquiry — deliverables | Step 2 → continue |
| `43-wedding-submitted.png` | Submission confirmed | After tapping Submit |
| `44-wedding-detail-locked.png` | Wedding in `inquiry`/`quotation_sent` | Locked landing |
| `45-wedding-detail-quotation-sent.png` | Admin sent quotation | Accept button visible |
| `46-wedding-detail-advance-pending.png` | Quotation accepted, advance requested | "Pay Advance" CTA |
| `47-wedding-detail-unlocked.png` | Advance paid → dashboard unlocked | Full dashboard |
| `48-wedding-event-card-bride.png` | Tap an event → bride side tab | Crew, tracking, etc. |
| `49-wedding-event-card-groom.png` | Same event → groom side tab | Compare bride vs groom |
| `50-wedding-event-with-deliverables.png` | After admin releases per-event photos | Photo grid inside event card |
| `51-wedding-event-feedback-form.png` | After event delivered | Feedback form |

## E. Crew (photographer / editor / videographer / team-lead)

Login as a crew account. The tab bar changes.

| File | Screen | How to reach |
|---|---|---|
| `60-crew-jobs.png` | Jobs (assigned bookings) | Bottom-tab → Jobs |
| `61-crew-job-detail.png` | Single job detail | Tap a job |
| `62-crew-assignments-day-by-day.png` | "My Work" tab | Bottom-tab → Work |
| `63-crew-assignment-with-disks.png` | Assignment showing hard-disk info | Scroll inside an assignment with a storage record |
| `64-crew-work-log-modal.png` | Submit work-log modal | Tap "Log work" on an assignment |
| `65-crew-history.png` | Completed jobs | Bottom-tab → History |
| `66-crew-certificates.png` | Certificates | Bottom-tab → Certs |
| `67-crew-profile.png` | Profile | Bottom-tab → Profile |
| `68-crew-notifications.png` | Notifications inbox | Bell icon |

## F. Cross-cutting / payment screens

| File | Screen | How to reach |
|---|---|---|
| `80-pay-now-button-mobile.png` | Mobile UI showing "Pay Advance" or "Pay Installment" CTA | Inside booking/wedding detail |
| `81-svc-payu-redirect.png` | "Continue to PayU" hosted page in SVC | Tap Pay → in-app browser |
| `82-payu-checkout.png` | PayU's hosted checkout (test) | After tapping Continue |
| `83-payu-result-success.png` | "Payment successful" landing | After successful pay |
| `84-payu-result-failure.png` | "Payment failed" landing | After failing a test card |

---

## Auto-captured (no work for you)

These get generated by `npm run screenshots` in `/admin` (see [SCREENSHOTS.md](../SCREENSHOTS.md)):

- `design-handoff/admin/00-login.png` … `13-reports.png`
- `design-handoff/web-pay/pay-payu-result-success.png` and `-failure.png`

You only need to drop the mobile PNGs into `design-handoff/mobile/`.
