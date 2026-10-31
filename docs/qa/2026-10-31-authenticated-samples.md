# Authenticated sample-user checks — 31 October 2026

## Isolation

The owner requested sample-user authentication and testing. All new sample bookings, quotations, payments, assignments and messages are in the local Firebase project `demo-auth-20261031`, using Auth `127.0.0.1:9099`, Firestore `127.0.0.1:8080`, Storage `127.0.0.1:9199` and the real Next.js API at `localhost:3112`. Production record writes: **0**. The existing Firestore emulator and unrelated projects were preserved.

The separate `codex/authenticated-native-qa` worktree has an emulator-only simulator profile. Its config rejects a non-demo project or remote API, disables OTA, uses a separate channel and app name, and permits local HTTP only for that QA build. Those build/config changes must not be merged into production.

## Executed authentication and API checks

| Method | Result |
| --- | --- |
| Real Firebase client SDK, all sample accounts | 10 customers, 10 photographers, 10 videographers, 10 team leads, 10 editors and one administrator authenticated. Each could read their own profile and notifications; customer jobs, crew functions/assignments and admin collections were checked according to role. **51/51 passed.** |
| Real HTTP requests with sample-user ID tokens | **12 groups passed:** sample sign-in; booking retry deduplication; quotation ownership/version acceptance; accepted quote immutability; reschedule resolution; advance rounding and cash retry deduplication; installment/final-balance guards and exact ledger total; assigned crew start/retry/completion; gallery ownership/release/selection; customer/studio conversation authorization; gear checkout/missing/recovery consistency; assigned editor completion. |
| Firestore client rules and actual mobile session code | Two emulator cases passed: customer gallery/rating query ownership and atomic crew start/recovery/completion with stale-cancellation rejection. |
| Firestore server transactions | One emulator case passed: concurrent schedule caps, quotation acceptance and progress history. |
| Signed-in admin browser | Sample admin signed in through the login form. Created a booking for a sample customer with photography quantity 2 and videography quantity 1; confirmed the request and sent a quotation. The booking initially reproduced the misleading unquoted payment summary; after the fix the UI showed “No quote”, outstanding “—” and “Quote pending”. A ₹5,000.25 quote exposed currency rounding. |

The HTTP financial lifecycle settled exactly **500025 paise** across three payment ledger records. Another customer could not approve the quote, record a payment, select the delivered gallery or post in the job conversation. Non-assigned crew could not start the job. Gallery selection intentionally filters foreign URLs rather than rejecting the entire request.

## Fixes and regression evidence

- Unquoted jobs no longer imply a completed payment. An accepted fully discounted quotation remains a quoted job and says “No payment due”. Three component regression cases cover missing quotes, paid quotes and zero-value accepted quotes.
- Shared mobile money display and the admin dashboard, bookings, weddings and reports formatters retain up to two decimal places. Whole-rupee values remain compact. Five regression cases verify exact paise and whole-rupee output.
- The eight focused cases failed on the relevant old behavior and passed after the fixes.
- Full baseline regression run with the new precision tests: admin **246 passed, 5 emulator cases skipped**; mobile **64 passed, 2 emulator cases skipped**. The mobile emulator cases and server transaction case were then executed separately as recorded above. The accepted zero-quote edge case was added afterward and passed in the eight-case focused run.
- Mobile TypeScript and all eight focused cases passed again after integration into main. The final optimized admin build passed, generating all 53 routes in a separate build directory. A first build in the dev servers' shared default output directory failed during page collection; an isolated output directory avoided that collision. Read-only independent review found no critical or important issues in the product diff. Android/iOS native runtime fingerprints remain unchanged, so the currency change is compatible with the existing native binaries.

## Native status and limits

QA simulator build `e62aa78b-8d64-40f6-ac0f-1e2b35d09e14` finished from QA config commit `ebc18efad8f14aa8063ee283bb7942f680cc740a`. Compiled configuration confirms the QA name, disabled OTA and local HTTP allowance. It was installed/launched on the iPhone 17 / iOS 26.4 simulator. The Mac locked before native authenticated UI interaction; simulator login and role screen acceptance are therefore **pending**, not counted as completed.

This is SDK/API/rules and partial signed-in browser coverage. It does not establish that every native button works. Physical-device push/GPS/photo saving, live photo-cloud upload, signed iOS distribution and store submission remain separate checks. The QA build predates the currency fix and needs a rebuild before that fix can be verified natively.
