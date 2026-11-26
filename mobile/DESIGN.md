# Team24Moments app design rules

Modern, calm, flat. Black and gold brand stays; the look is closer to Apple Wallet, Airbnb Trips or Uber than to a print brochure. Every screen answers "what is this, and what do I do next?" within one glance.

## Colour (use `COLORS` from `constants`, never new hex values)
- Page `COLORS.bg` (#0A0A0B). Cards `COLORS.bgCard` (#141417). Raised / inputs / secondary buttons `COLORS.bgElevated` (#1B1B1F).
- Text: `textPrimary` for titles and values, `textSecondary` for supporting text, `textTertiary` only for hints.
- **Gold is for action and the current step only**: primary buttons, the active tab, the one highlighted "next step" card, progress fills, links. Headings, section titles, labels and icons in lists are NOT gold.
- Status colours only inside small status chips (tonal background at ~14%, coloured text).

## Type
- Display: Outfit (`FONTS.heading` 700, `FONTS.headingMedium` 600). Body/UI: Inter (`FONTS.body`, `bodyMedium`, `bodySemiBold`).
- No serif, no italics. (The `FONTS.serif*` keys now map to Outfit for compatibility; don't add new uses.)
- Screen title (top-level tab): 30, Outfit 700, letterSpacing -0.6, left aligned.
- Section title: 18, Outfit 600, sentence case ("Your bookings"), textPrimary, optional "See all" link in gold on the right.
- **No ALL-CAPS letter-spaced eyebrows** ("THE WEDDING", "SHORTCUTS", "YOUR FUNCTIONS"). Use sentence-case section titles. The only uppercase allowed is a tiny chip or a 11.5px stat label, and sparingly.
- Body 15.5–16, line height ~1.45. Minimum readable 12.5.

## Shape and spacing
- Radius: chips full, inputs/buttons 14 (`RADIUS.md`), cards 20 (`RADIUS.lg`), sheets 26 (`RADIUS.xl`).
- Page side padding 20. Space between cards 12. Inside cards 18–20. Between sections 28.
- Cards: `bgCard`, hairline `COLORS.border`, no heavy shadows, no gold borders, no double frames, no gradients (except the one hero/next-step card, which may use a very soft gold tint `accentBg`).

## Components
- Primary action: `GoldButton` (flat solid gold). One per screen area. Secondary: `OutlineButton` (tonal grey). Tertiary: gold text link.
- Back: `ScreenHeader` (round back button, title 21).
- List row: 56+ high, leading 40px icon tile (radius 12, `bgElevated`, icon `textPrimary` or gold if it's the current item), title 16 Inter semibold, subtitle 14 textSecondary, trailing chevron `textTertiary`.
- Status chip: pill, 12.5 Inter semibold, tonal background.
- Progress: a thin 6px rounded bar (gold fill on `bgElevated`) + one line "Step 2 of 5 · Price quote". Prefer this over rows of dots.
- Empty state: 56px tonal circle with icon, title 18, one line of help, one button.
- Key/value details: label 13.5 textSecondary on the left, value 15 textPrimary on the right, hairline separators.
- Sticky bottom action on long forms/detail screens when there is one obvious next action.

## Copy
- Short, plain, sentence case. Name the action ("Accept price", "Pay advance", "Start job"). No jargon or system words.
