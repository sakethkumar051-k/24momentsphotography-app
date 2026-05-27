# Design handoff — how to generate the full screenshot set

Two halves:

1. **Admin (Next.js)** — fully automated via Playwright. ~2 minutes.
2. **Mobile (React Native)** — manual, follow the checklist in [mobile/CHECKLIST.md](mobile/CHECKLIST.md). I'll explain why this can't be automated below.

The output goes into:
```
design-handoff/
├── admin/        # auto-generated
├── mobile/       # capture by hand from iPhone
└── web-pay/      # auto-generated (PayU result variants)
```

---

## 1. Admin — auto-screenshots

Pre-reqs (already done): `playwright` is installed, Chromium is downloaded.

**Run it:**

```bash
# In one terminal — admin server must be running
cd admin
npm run dev
```

```bash
# In another terminal — set creds + run script
cd admin
ADMIN_EMAIL=naveen@24moments.com ADMIN_PASSWORD='your-password' npm run screenshots
```

The script will:
- Open Chromium headless
- Sign in once
- Walk every admin route + open the slide-over for the first booking/wedding + click each tab inside the wedding drawer
- Save full-page PNGs at 2880×1800 (1440×900 viewport @ 2× scale)

**Output:**
```
design-handoff/admin/
├── 00-login.png
├── 01-dashboard.png
├── 02-bookings-list.png
├── 03-bookings-detail-drawer.png
├── 04-weddings-list.png
├── 05-weddings-detail-overview.png
├── 06-weddings-detail-events.png
├── 07-weddings-detail-quotation.png
├── 08-weddings-detail-payments.png
├── 09-weddings-detail-chat.png
├── 10-customers.png
├── 11-team.png
├── 12-storage.png
└── 13-reports.png

design-handoff/web-pay/
├── pay-payu-result-success.png
└── pay-payu-result-failure.png
```

**Tips:**
- Run with `BASE_URL=https://backing-crisping-tidy.ngrok-free.dev` to capture against the public ngrok URL instead of localhost — useful if you want to verify what an external browser sees.
- Run with `VIEWPORT=iphone` to get mobile-width admin screenshots (handy for showing how the admin looks on a phone, e.g. on-the-go reviewing).
- Tweak `admin/scripts/screenshot.mjs` to add more routes or skip ones that error out (e.g. if a row is empty and the drawer click fails).

**If a particular shot fails** (e.g. `03-bookings-detail-drawer.png` because there are no bookings yet): create a sample booking first, then re-run. Existing images are overwritten so it's safe to re-run as many times as you want.

---

## 2. Mobile — manual capture

I can't auto-screenshot the mobile app because:
- iOS Simulator screenshots need `xcrun simctl io booted screenshot` against a running simulator with the app side-loaded — and you've been testing on a real iPhone, not the simulator.
- Detox / Maestro setups give us automated mobile screenshots but require ~30min of additional config and a dev build of the app, which doesn't exist yet.

So instead: follow the **checklist in [mobile/CHECKLIST.md](mobile/CHECKLIST.md)**. It lists every screen, the state to put it in, and the filename to save it as. ~50 screens, takes about 20 minutes if you have the data set up.

**Tips:**
- Use iOS Side+VolUp to take a screenshot. AirDrop to your Mac. Drop the file in `design-handoff/mobile/` with the filename from the checklist.
- For state-dependent screens (e.g. "advance pending"), set the state in the admin first, then refresh mobile, then screenshot.
- iPhone resolution defaults to ~1170×2532 — perfect for design review.

---

## 3. Hand to the design pass

When you've got the full set, just zip the `design-handoff/` folder and give it to the design tool/agent. The filenames already encode the user-journey order so a reviewer can read the flow naturally.

```bash
cd /Users/sakethkumar/24moments-app
zip -r design-handoff.zip design-handoff/
```

That zip is what you send.
