# Studio desk redesign

The admin keeps the original gold (`#C9A84C`) and black (`#0A0A0B`) theme. The redesign makes the main workflows easier to find and gives each screen readable controls, consistent spacing, and phone layouts.

- Home shows common actions, automatically derived tasks, and upcoming shoots. Financial balances reuse the existing ledger calculations.
- Add a booking opens a three-step flow: customer, event details, review. It supports both shoots and multi-function weddings. Prices, team assignment, and delivery remain in the existing job workspaces.
- New walk-in customers are contact profiles, not Firebase Auth accounts. Existing customer profiles are reused by mobile number. No message or payment request is sent when a job is created.
- Saves use an authenticated, validated server endpoint. Customer, job, and idempotency receipt are committed together. Concurrent retries create one job; changed details against an already committed request are rejected.
- Navigation groups everyday work separately from studio management. Help provides page-specific steps, keyboard dismissal, focus management, and optional browser text-to-speech.
- Booking and wedding lists become labeled cards on phones. Customer, team, and storage tables also switch to cards on narrow screens.
- Existing quotation, payment, crew, files, equipment, reports, and delivery operations are retained.

## Verification

Run `./scripts/preflight.sh --fast` for admin/mobile type checking and all current unit tests. Run `npm --prefix admin run build` for the production build.

For an isolated local production preview, run:

```sh
NEXT_BUILD_DIR=.next-redesign npm --prefix admin run build
NEXT_BUILD_DIR=.next-redesign npm --prefix admin run start -- --port 3100
node admin/scripts/verify-redesign.cjs
```

The browser script uses the locally configured Firebase service credentials to authenticate an existing admin and read current data. Screenshots and a verification report go to `output/admin-redesign/`. Booking submissions in browser verification are intercepted and mocked; they do not create real jobs. API tests separately check authorization, validation, atomicity, and idempotency with an in-memory database. Set `VERIFY_URL` to verify another deployment, or `VERIFY_ONLY=1` to run interaction checks without the route screenshot sweep.

No production credentials or customer screenshots should be committed.

Wedding functions load, save, and delete through the verified admin session, avoiding a second browser Firebase permission check. Function creation uses a stable ID for retries. Date/time controls use the native dark color scheme so picker icons remain visible. `node admin/scripts/verify-wedding-functions.cjs` checks an owner session without browser Firebase authentication; saves are mocked and no real function is created.
