# 24 Moments — design pass brief

## What this document is

A complete brief for a design pass on **24 Moments**, a wedding & event photography studio's customer + admin + crew apps. You're getting screenshots of every screen alongside this. Goal: turn the current functional-but-rough UI into a **premium, restrained, calm, high-trust product** — the kind of app a couple choosing between five-figure photography contracts feels confident handing over their event to.

Think **Apple, Linear, Arc browser, Things 3, Cal Newport's website**. Not Stripe-glossy. Not Instagram-busy. Not Material-default.

Read this whole document before starting. The "what to preserve" and "what to fix" sections are the most important.

---

## 1. Product

**24 Moments / Team Moments** is a Bangalore/Hyderabad-area photography studio. They shoot weddings (multi-event packages over weeks) and single events (portrait, corporate, birthday, maternity, newborn).

There are three apps:

| App | Tech | Audience |
|---|---|---|
| **Mobile** (`mobile/`) | Expo / React Native, custom UI components | Customers booking sessions, photographers/editors/team-leads on jobs |
| **Admin web** (`admin/`) | Next.js 14, Tailwind, custom design tokens | Studio admins managing the full lifecycle |
| **Public payment pages** (`admin/app/pay/...`) | Same Next.js | Brief screens for PayU/Razorpay redirects |

The product has a strong **lifecycle model**:

1. Customer submits inquiry / booking with details + camera count
2. Admin sends a **quotation** (line items, total)
3. Customer accepts → admin requests an **advance payment** (10–50% of total)
4. Customer pays advance → **dashboard unlocks**
5. Admin schedules **installments** for the balance
6. Per-event lifecycle (Zomato-style live tracking): preparing → crew dispatched → on site → shoot in progress → shoot complete → first copy → data copied → editing → review ready → delivered
7. Per-event: **Album lifecycle** (photos selecting → designing → printing → shipped → delivered)
8. Per-event: **Hard-disk delivery** (in studio → in transit → delivered)
9. Customer reviews/feedback
10. Crew sees day-by-day work assignments + which hard disk holds the data

This is **not a quick-booking app**. It's an ongoing relationship spanning weeks. The UI has to feel like a coordinator, not a checkout.

---

## 2. Brand direction (where to land)

### Mood

> **"Quiet luxury. Indian wedding heritage filtered through 2026 design sensibility. The product equivalent of a Smythson notebook — dark, gold, hand-felt, never shouting."**

Concrete reference points:

- **Apple's Apple Watch app** — restrained, lots of breathing room, dense info gracefully arranged
- **Linear** — typography precision, sub-pixel attention to weights, calm color logic
- **Things 3** — every interaction designed for a single hand, nothing decorative
- **The Frank Body / Aesop digital surfaces** — high-contrast minimalism with one warm accent

### Color palette (current — keep the soul, refine the execution)

```
Background      #080808  (near-black, NOT pure black — pure black is harsh)
Surface         #111111
Surface-2       #1A1A26  (cards, drawers)
Border          rgba(255,255,255,0.08)
Border-strong   rgba(255,255,255,0.14)
Text-primary    #F5F5F0  (off-white, warm)
Text-secondary  #8A8A9A
Text-muted      #5A5A6A

Accent (gold)   #C9A84C  (the brand colour — use sparingly!)
Accent-light    #E8C97A
Accent-dark     #A88830

Success         #10B981
Warning         #F59E0B
Danger          #EF4444
```

**Gold rules:**
- Gold is the brand. Use it ONLY for: primary CTAs, the "24" logo mark, navigation highlights, success states for currency amounts.
- Never use gold for body text, dividers, or icons unless they're the primary action.
- Gold with high opacity = important. Gold at low opacity (gold/10, gold/15) = surface tint, supporting role.

### Typography

Current setup uses **Outfit** (display/heading) and **Inter** (body). They work — but the type scale and weight choices are inconsistent. Recommend keeping the same families and tightening the system:

```
Display       Outfit 700, -1% letter-spacing
Heading L     Outfit 600, -0.5% letter-spacing
Heading M     Outfit 600, 0
Heading S     Outfit 500, 0
Body L        Inter 400, +1% letter-spacing
Body          Inter 400
Body M        Inter 500
Caption       Inter 500, +5% letter-spacing, uppercase (for eyebrow labels)
Numerals      always tabular (font-feature-settings: 'tnum')
```

Mono (for txn IDs, hashes): **JetBrains Mono** at 11–12px, low weight, very subtle.

If you want to suggest one alternative pairing: a transitional serif (e.g. **Tiempos Headline** or free **Newsreader**) for the "24 Moments" wordmark + display text on premium pages would push the wedding-heritage vibe further. But the rest stays Inter/Outfit. Don't go full serif — would tilt this into wedding-invitation kitsch.

### Iconography

Currently using **Ionicons** (mobile) and **lucide-react** (web). Both fine — keep them.

- Icon sizes should be 14, 16, 18, 20, 24 only — no random in-betweens.
- Stroke 1.5 across the board (lucide default is 2; bring down).
- Match icon weight to the text next to it.

### Spacing

Use a **4px base grid**: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. Cards radius = 16. Buttons radius = 12. Pills radius = 999. Drawers radius = 20 top corners only.

### Motion

- Page transitions: **220ms ease-out**, fade + 6px translateY
- Card hover: **150ms** to a 4% lighter background, no scale
- Modals / drawers: **240ms cubic-bezier(0.32, 0.72, 0, 1)** spring-out
- Spinners: only show after 250ms delay (otherwise they flash for nothing)
- **No** scaling, bouncing, particle effects. The brand is calm.

---

## 3. The single biggest UX bug to fix

Right now the customer dashboard is a sequence of **stacked cards** (event details, quotation, advance, installments, live tracking, deliverables, feedback, ratings…). On a real booking with everything wired up, a customer scrolls past 10–15 cards. It's overwhelming and feels like a developer's checklist, not a product.

**The redesign must collapse this into a clear three-stage architecture:**

1. **Hero status block at top** — one obvious "what to do next" CTA. ("Pay advance to unlock", "Review your photo selection", "Choose installment plan", "Submit final feedback".)
2. **Smart-collapsing details below** — sections that expand/collapse based on lifecycle state. Don't show "Album printing" before the shoot has happened.
3. **Quiet metadata at the bottom** — txn IDs, version numbers, timestamps. Should feel like a footer.

Treat the dashboard like a hospitality concierge: at any moment, the customer should know **the one thing they need to do next** and feel that everything else is being handled.

---

## 4. What to preserve (DO NOT change these)

These are intentional and the studio loves them:

1. **Gold accent on near-black**. The brand. Don't propose blue/green/purple themes.
2. **The "24" logomark in a gold-gradient rounded square**. Hero element of the brand.
3. **Bride/Groom side-by-side toggle** on wedding event cards. Functional requirement: per-side teams for Indian weddings.
4. **Zomato-style live tracking timeline**. Customers love seeing progress; just refine the visual treatment (current vertical timeline is fine, refine the dot/line/typography).
5. **Camera count selector** during booking. Camera count is part of the quote — preserve as a primary input.
6. **Customer-facing terminology** — "Quotation" not "Quote", "Advance" not "Deposit", "Deliverables" not "Files". Studio context, not generic product.

---

## 5. What to fix (priority order)

### P0 — make-or-break

1. **Customer booking detail screen (mobile)** — currently 10+ stacked cards. Redesign per §3 above.
2. **Customer wedding detail screen (mobile)** — same problem, magnified by multi-event state. Each event card itself has 6+ collapsible regions.
3. **Admin booking detail drawer** — slide-over with no visual hierarchy; every section is a flat collapsible row. Should feel like a focused workspace, not a settings menu.
4. **Admin weddings page** — list view is dense; quotation tab and events tab feel like spreadsheets. Needs structure.

### P1 — high impact

5. **Empty states** are bare. Every empty list (bookings, weddings, customers, work assignments, installments) needs a small illustration/icon + 1-line copy + primary CTA.
6. **Form fields** are inconsistent across the app. Some have icons, some don't. Borders vary. Standardize a single text input + select + textarea + date picker.
7. **The customer booking-creation flow** is a 3-step wizard with progress dots. It works but the steps themselves feel like a long form. Consider conversational layout (one question per screen, big touch targets, swipe to next).
8. **Admin top nav + sidebar** — currently a sidebar with command palette (`⌘K`). The command palette is great; the sidebar is bland. Lean into the command palette being the primary nav for power users.

### P2 — refinements

9. **Currency formatting** — already using `formatPrice` but the visual treatment of large amounts (₹2,94,811) is inconsistent across screens. Standardize: tabular numerals, gold for primary amounts, secondary for sub-totals.
10. **Status pills / badges** — currently each section invents its own. Consolidate into one badge component with size variants and a fixed palette.
11. **Lifecycle steppers** (live tracking, album, disk delivery) — each is implemented separately with slight visual differences. Unify.
12. **The PayU result page** (post-payment) — currently looks like a Stripe receipt. Should feel like a brief, elegant moment of confirmation.

### P3 — nice-to-have

13. Alternative serif wordmark for "24 Moments" on the splash and login screens — see typography note above.
14. A subtle "ambient gold glow" on hero areas — already there on customer home but inconsistent.
15. Skeleton loaders that match the actual layout (currently generic gray rectangles).

---

## 6. Per-surface notes

### Mobile — customer

- **Home (`10-customer-home.png`)**: actually one of the better-looking screens already. The wedding hero card is strong. **Keep** the hero. **Improve** the service-type grid below — currently a 2-col grid of identical cards; consider varying sizes (wedding gets bigger card, others smaller).
- **Book flow (`13-15-`)**: 3-step wizard. Currently step 2 has date/time/cameras/location/notes all crammed onto one screen. Split into one-thing-per-screen for breathing room.
- **Booking detail (`20-29-`)**: priority P0. See §3.
- **Wedding detail (`44-51-`)**: priority P0. The unlocked dashboard layout especially needs help — total/paid/remaining payment summary, then events, then deliverables. Currently jumbled.
- **Bookings list (`12-`)**: today is a vertical list of booking cards. Information density is fine, but the cards have too much visual weight (heavy borders, big shadows). Make them lighter — almost like Linear's issue rows.
- **Notifications (`18-`, `68-`)**: currently a timeline-style list. Fine.
- **Profile (`17-`, `67-`)**: very plain. Add a profile photo upload with the gold-ring treatment.

### Mobile — crew

- **Jobs (`60-`)** and **Assignments (`62-`)** are two parallel surfaces. Today they're disconnected — Jobs comes from `bookings.assignedPhotographerId`, Assignments comes from a separate `workAssignments` collection. Find a way to **unify them visually** so a photographer doesn't have to mentally switch.
- **Hard-disk display inside an assignment (`63-`)** is the most "engineering-output-as-UI" surface in the app. Recompose into a clean card with disk name + serial + folder path as a callout.
- **Work-log modal (`64-`)** is currently a basic Alert-like sheet. Make it feel like a calm "log a moment" experience — a full-screen sheet with hours-input, notes textarea, and a hero submit button.

### Admin — web

- **Bookings list (`02-`)**: a Tailwind table. Functional but bland. Linear or Height.app are good references for table density done right.
- **Bookings drawer (`03-`)**: 480px wide slide-over. Way too many sections stacked vertically (Customer / Event / Status / Quotation / Advance / Installments / Live Tracking / Work Assignments / Album / Disk Delivery / Balance Payment / Delivery / Storage / Work Log / Record). The redesign should **collapse this into a tabbed workspace**: Overview, Quotation, Lifecycle, Crew, Files.
- **Weddings drawer (`05-09-`)**: already has tabs (Overview, Events, Quotation, Payments, Chat) — better than bookings. Refine the typography and spacing in each tab.
- **Customers, Team, Storage, Reports (`10-13-`)**: all boilerplate tables. Make them feel intentional. Reports especially — currently shows simple Recharts. Could be a lot more interesting.

### Public payment pages

- **`/pay/payu/[txnid]`** — auto-redirecting page. Currently a card with "Continue to PayU →". Fine; small refinements only.
- **`/payu/result`** — success/failure landing. Currently OK. Suggest: include the studio logo prominently to remind the customer they've paid the right merchant; a small "What happens next" line.

---

## 7. Constraints

- **Stack lock-in**: Mobile is React Native + Expo. No web-only CSS effects (e.g. `backdrop-filter` is partially supported via `expo-blur` but be conservative). Custom fonts work, but only via `@expo-google-fonts` or local font files.
- **Form components on mobile**: the studio is using custom UI (`mobile/components/ui/`). Anything in your redesign needs to be implementable with React Native primitives + the design tokens. Don't propose Material's `<TextField>` or web-only components.
- **Admin uses Tailwind**: design tokens get translated to Tailwind classes. Stick to spacing/sizes from the 4px grid above so the implementation maps cleanly.
- **No third-party UI libraries** — no shadcn import, no Material, no Chakra. Custom components only.
- **iOS Safe Area** matters on every mobile screen. Don't put CTAs flush with the bottom of the device — leave 24px above the home indicator.
- **No paid fonts** unless the studio explicitly approves. Free options for serifs: Newsreader, Cormorant Garamond, Playfair Display.

---

## 8. Out of scope (don't touch)

- Database schema, API endpoints, business logic.
- Lifecycle stages or terminology (those are tied to operations).
- Authentication flow logic — the screens can be redesigned but the steps stay (email/password → optional OTP).
- Indian-rupee formatting (always `₹` prefix, lakhs/crores grouping).
- Razorpay / PayU branding on payment pages — those have to be visible per gateway TOS.

---

## 9. What to deliver back

For each top-priority screen (P0 + P1):

1. **Annotated mockup** — the redesigned screen with callouts explaining the changes
2. **Light-mode handling note** — if any screen would benefit from a light mode variant (probably none, but flag it if so)
3. **Component spec** for any new shared component (button variant, card variant, etc.)
4. **Mobile + tablet responsive notes** if relevant

For the rest (P2/P3) — even a quick pass with general direction is enough.

A simple **before/after pair** for each redesigned screen is the most useful artifact.

A **design tokens file** (CSS custom properties or Tailwind config) showing the refined palette + type scale is also welcome.

---

## 10. Tone for any copywriting suggestions

- **Customer-facing copy**: warm, confident, never apologetic. Studio talks to couples like a trusted friend who's done a hundred weddings, not like a SaaS product trying to be helpful.
  - Good: *"Your team is being assembled."*
  - Bad: *"We're working on assigning your photographer 🙌"*
- **Admin-facing copy**: precise, dense, no filler. Studio admins will be in the app every day; reduce friction.
- **Error states**: short, factual, never blame the user.
- **Empty states**: invite action, don't apologize for emptiness.

---

## TL;DR

> Calm, dark, gold. Premium without flash. Wedding heritage without kitsch. Less stacked-cards, more lifecycle-aware. Linear's discipline meets Apple's restraint, with one warm-gold accent that means "important". Type discipline first, then layout, then color. Save flourishes for moments where the customer's story actually justifies them — accepting a quotation, the moment their advance unlocks the dashboard, the day photos are released.
