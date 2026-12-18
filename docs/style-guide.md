# UI style guide

For anything FilmCue draws. The reference implementation is the card in `entrypoints/amazon.content.ts`.

## Principles
- Quiet and dark, so it reads as separate from Amazon's page.
- Verdict first, then one headline number. Breakdowns and settings go behind **Details**.
- Label estimates and guesses as such.

## Tokens
Defined on `:host`. Use the variables; don't add raw colors, spacing or font sizes in rules.

| Token | Value | Use |
|---|---|---|
| `--fc-bg` | `#111418` | Card background |
| `--fc-surface` | `#1b2027` | Inputs, buttons |
| `--fc-border` | `#303741` | Borders, dividers |
| `--fc-text` | `#f3f4f6` | Primary text |
| `--fc-text-muted` | `#a1a9b5` | Labels, captions, section titles |
| `--fc-focus` | `#7cb7ff` | Focus ring only |
| `--fc-worth` / `--fc-maybe` / `--fc-skip` | `#4ade80` / `#fbbf24` / `#f87171` | Verdict text only, always with words |
| `--fc-space-1..4` | 4, 8, 12, 16px | All padding, gaps, margins |
| `--fc-radius-s` / `-l` | 8 / 16px | Controls / cards |
| `--fc-font-s` / `-m` / `-l` | 11 / 13 / 28px | Captions / body / headline number |

## Type
- `system-ui`. Weights 400 and 600 only.
- Numbers use `tabular-nums` and align right.
- Sentence case. Section titles are uppercased with CSS.

## Components
- **Section:** top border, `--fc-space-3` above and below, muted `h2`.
- **Stat row:** `dl` grid, label left, value right in weight 600.
- **Field:** muted label above a 32px control, full width.
- **Icon button:** 28px square, surface background, `aria-label` required.

## Rules
- Render inside the shadow root so Amazon's CSS can't leak in or out.
- Keep the visible focus ring on every control.
- Page data goes in with `textContent`, never `innerHTML`.
- Missing values show `—`, or a short plain phrase for the headline ("Not enough data").
