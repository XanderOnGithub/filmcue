# UI style guide

For anything FilmCue draws. The reference implementation is the card in `entrypoints/amazon.content.ts`.

## Principles
- Quiet, so it reads as separate from Amazon's page. Light or dark follows the browser's `prefers-color-scheme`.
- Verdict first (a pill tag), then one headline number, then three counts. Breakdowns and settings go behind **Details**.
- Label estimates and guesses as such.

## Tokens
Defined on `:host` (light values), overridden in a `prefers-color-scheme: dark` block. Use the variables; don't add raw colors, spacing or font sizes in rules.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--fc-bg` | `#ffffff` | `#111418` | Card background |
| `--fc-surface` | `#f3f4f6` | `#1b2027` | Inputs |
| `--fc-border` | `#e1e4e8` | `#303741` | Borders, dividers |
| `--fc-text` | `#14171c` | `#f3f4f6` | Primary text |
| `--fc-text-muted` | `#596270` | `#a1a9b5` | Labels, captions, section titles, close icon |
| `--fc-accent` / `--fc-focus` | `#2563eb` | `#7cb7ff` | Brand accent, focus ring |
| `--fc-worth` (+ `--fc-on-worth`) | `#15803d` / `#fff` | `#4ade80` / `#0b1f10` | Verdict pill fill / text |
| `--fc-maybe` (+ `--fc-on-maybe`) | `#fbbf24` / `#1f1300` | same | Verdict pill fill / text |
| `--fc-skip` (+ `--fc-on-skip`) | `#dc2626` / `#fff` | `#f87171` / `#2a0a0a` | Verdict pill fill / text |
| `--fc-neutral` (+ `--fc-on-neutral`) | `#e5e7eb` / `#14171c` | `#303741` / `#f3f4f6` | "Scroll to check" pill |
| `--fc-space-1..5` | 4, 8, 12, 16, 20px | | All padding, gaps, margins |
| `--fc-radius-s` / `-l` / `-pill` | 8 / 16 / 999px | | Controls / card / verdict pill |
| `--fc-font-s` / `-m` / `-pill` / `-stat` / `-l` | 11 / 13 / 12 / 20 / 28px | | Captions / body / pill / count / headline |

Spacing rhythm: pill to number 16, number to caption 8, caption to counts 20.

## Type
- `'Inter', system-ui, sans-serif`. Weights 400 and 600 only. Inter is used when installed; the extension does not bundle or fetch the font (that would need extra manifest access).
- Numbers use `tabular-nums` and align right.
- Sentence case. Section titles are uppercased with CSS.

## Components
- **Section:** top border, `--fc-space-3` above and below, muted `h2`.
- **Verdict pill:** fully rounded (the "No video section" and "Reading the page…" states use the neutral fill), 12px / 600, solid fill with the matching `--fc-on-*` text. Always carries words.
- **Count columns:** three equal columns, number (20px / 600) over a muted 11px label. Unknown counts show `—`.
- **Detail row:** `dl` grid, label left, value right in weight 600.
- **Field:** muted label above a 32px control, full width.
- **Close icon:** plain ×, no border or fill, 28px hit area, muted color, `aria-label` required. Closing hides the card for that product until you open another one.

## Rules
- Render inside the shadow root so Amazon's CSS can't leak in or out.
- Keep the visible focus ring on every control.
- Page data goes in with `textContent`, never `innerHTML`.
- Missing values show `—`, or a short plain phrase for the headline ("No dollar estimate: couldn't find a price.").

## Brand

- **Wordmark:** lowercase "filmcue", Inter 600, with the i-dot replaced by a rounded play triangle in the accent color. Files: `branding/wordmark-light.svg`, `branding/wordmark-dark.svg` (letters are outlines, no font needed).
- **Icon:** `branding/icon.svg`. Blue `#2563EB` rounded square (radius 22% of width) with a white rounded play triangle centered. PNGs for the extension are in `public/icon/` (16, 32, 48, 96, 128).
- Use the icon at 16px beside the name in the card header. Do not recolor the icon; the dark-mode accent `#7CB7FF` applies to the wordmark's triangle only.
- Keep clear space around the wordmark equal to the height of the "i" stem.
