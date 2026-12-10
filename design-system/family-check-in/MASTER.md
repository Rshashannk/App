# Family Check-in design system (master)

Status: accepted for v0.1. Source of truth for the mobile app UI. Tokens live in
`apps/mobile/src/theme.ts`, components in `apps/mobile/src/ui.tsx`. A page-specific rule goes in
`pages/<screen>.md` and wins over this file.

## Who it is for

- **Parent (65+):** one daily tap, medicine ticks. Often low vision, shaky hands, little patience
  for menus, may read Hindi, Telugu or Spanish rather than English.
- **Family (30-50):** glances at the status a few times a day, acts fast when something is wrong.

So: calm, plain, big, obvious. Nothing clever. Every screen answers one question.

## Principles

1. **One job per screen.** Home screens show status and today's medicines only. Everything else
   (language, codes, test alert, privacy, sign out) lives in Settings.
2. **Status first.** The top card says, in one sentence with an icon and a colour, whether the
   parent is okay. Colour is never the only cue: there is always an icon and words.
3. **Big targets.** 56 dp minimum on family screens, 64 dp on parent screens; the parent's
   "I'm okay" button is at least 220 dp tall. Hit slop on every small control.
4. **Words over icons.** Icons sit beside labels, never alone (the one icon-only control, the
   settings gear, also has a labelled row lower on the screen and a spoken label).
5. **No pop-ups.** Destructive actions arm on the first tap (the button turns solid red and a
   warning appears) and act on the second.
6. **Forgiving.** Offline taps are saved and sent later, and the screen says so.

## Tokens

| Token      | Value     | Use                                                |
| ---------- | --------- | -------------------------------------------------- |
| `bg`       | `#F3F6FA` | screen canvas                                      |
| `surface`  | `#FFFFFF` | cards                                              |
| `text`     | `#172033` | body and titles                                    |
| `muted`    | `#4A5468` | hints, timestamps                                  |
| `primary`  | `#1F5FBF` | actions, links (pressed `#174A96`, soft `#E4EDFB`) |
| `ok`       | `#1B7A3A` | checked in, taken, the big button (soft `#E2F3E7`) |
| `warn`     | `#8A4B00` | not yet, paused, phone not seen (soft `#FFF1D9`)   |
| `error`    | `#B3261E` | missed, alerts, delete (soft `#FBE8E6`)            |
| `border`   | `#7D8799` | input and outlined-button edges (3:1)              |
| `hairline` | `#DCE2EA` | decorative dividers only                           |

Every text/background pair used is at least 4.5:1 and every control edge 3:1, checked in CI by
`apps/mobile/test/i18n.test.ts`.

Spacing is a 4 dp rhythm: 4, 8, 12, 16, 24, 32, 48. Radii: 10 (inputs), 16 (cards, buttons),
24+ (the big button), pills fully round.

## Type

- **Atkinson Hyperlegible** (400, 700) for English and Spanish: designed by the Braille Institute
  for low-vision readers, clear 0/O and 1/l/I.
- **System fonts** for Hindi and Telugu (Atkinson has no Devanagari or Telugu glyphs).
- Sizes, family / parent: body 18/22, small 16/19, button 18/22, title 28/32. Nothing under 16.
  The phone's own font-size setting still scales on top.

## Components (ui.tsx)

`Screen` (safe area, big labelled Back, readable max width, pull to refresh) · `Title`,
`Heading`, `Body`, `Small` · `Button` (primary, secondary, quiet, danger, dangerSolid, huge;
optional icon; stacked for rows of three) · `Field` (visible label, hint, error under the field) ·
`Checkbox` (whole row is the target) · `Card` (optional tone) · `StatusHero` · `Banner` ·
`NavRow` / `NavGroup` · `Pill` · `Choice` (radio chips) · `IconButton` · `Icon` (Ionicons,
hidden from screen readers when beside text).

## Do not

- Emoji or "✓" characters as icons; use `Icon`.
- Raw hex values in screens; use `colors` / `tones`.
- Text under 16 dp, placeholder-only labels, or errors only at the top of a form.
- New buttons on a home screen without removing one.

## Pre-delivery checks

- Screenshot every screen in English and Hindi at 390 x 844, and the parent screens with the
  phone's largest font size (release verification #16).
- Screen reader pass on the parent home: "I'm okay" button, medicines, settings in order.
