# Dark theme for the app

**Date:** 2026-12-17 · **Status:** approved by the maintainer, 2026-12-17

The handoff is `docs/superpowers/handoffs/2026-12-17-dark-theme/` (`README.md`, and `preview.html`, which shows
the palette on app pieces in both themes and measures contrast live). This spec copies every token name and
value it needs, so it can be read without the handoff. Counts were re-run on `beta` at `2a023cb6` on
2026-12-17 (Appendix A).

## 1. What we are building

A dark theme for the signed-in app, the auth pages and sign-up, chosen in Settings as **System / Light /
Dark**. The landing page (`/`) and `/contact` stay light. Today the app is light only: `index.css` pins
`color-scheme: light` (commits `d208d2b3` and `35f6acf8`, after OS dark mode painted unstyled controls
near-black and unstyled text white on white), and two specs put dark out of scope
(`2026-10-19-shared-ui-components-design.md`: "dark mode"; `2026-11-19-design-system-from-code-design.md`:
"The app is light only"). This spec supersedes those lines.

Dark styling that exists today and is **not** part of this work: the emails' `prefers-color-scheme` rules, the
landing page's chrome (`--gt-mkt-*`), and Modal `tone="dark"` with its twelve `--gt-dark-*` tokens, used only by
"What's new" on the landing page.

## 2. Decisions

The maintainer answered the handoff's seven questions on 2026-12-17; the rest are this spec's.

| # | Decision | From |
|---|---|---|
| 1 | A green-tinted dark at OKLCH chroma 0.014, under half the landing green's saturation (§4). | maintainer |
| 2 | System, Light and Dark. **System is the default** for new and existing users, so existing users on a dark OS see the app turn dark the day this merges. | maintainer |
| 3 | The theme is an attribute, `data-theme="light"` or `"dark"`, on `<html>`. A script resolves System to one of the two; CSS never reads `prefers-color-scheme`. A nested element can force a theme. | handoff |
| 4 | The app, the auth pages and sign-up are themed. The landing and contact pages stay light, dialogs included. Every other route follows the setting, signed in or not (`/unsubscribe`, `/oauth/consent` and the 404 included). | maintainer |
| 5 | **Primitives never change with the theme; only aliases do.** `--gt-gray-800` is that exact colour in both themes. Code uses aliases, and a primitive only where the colour is constant by intent, marked as in §9. | handoff |
| 6 | The status solids (`--gt-success`, `--gt-warning`, `--gt-error`, `--gt-info`, `--gt-accent`) keep their value in both themes and keep a white label. Their `-text` and `-soft` halves flip. | handoff |
| 7 | The primary green is the exception: on dark it is a lighter fill (`green-400`) with dark ink (`night-950`), through a new `--gt-on-primary` (§5). | maintainer |
| 8 | **Light does not change**, except the moves listed in §8.2, which the maintainer approved. | maintainer |
| 9 | The preference is per device, in `localStorage`. No backend change. | maintainer |
| 10 | The control is "Theme: System, Light, Dark" in a new **General** section of Settings, second in the list after Profile. Settings still opens on Profile. | maintainer, position this spec's |
| 11 | `--gt-dark-*` and Modal `tone="dark"` are retired later, in favour of a nested `data-theme="dark"` scope, in a change of their own (it moves the "What's new" sheet's colour). | maintainer |
| 12 | **One branch, one pull request into `beta`, one whole-branch review** (§12). Dark is complete when the pull request opens, so there is no switch to hide it on `beta`. | maintainer |
| 13 | Proof that light did not move is a light-diff script on every stage, plus one set of screenshots before the pull request (§8). | maintainer |

## 3. Vocabulary

- **Primitive**: a ramp step (`--gt-green-500`, `--gt-night-850`). Constant in every theme.
- **Alias**: a token that names a role (`--gt-surface`, `--gt-text-primary`). Declared once per theme.
- **Alias of aliases**: an alias whose value reads other aliases (`--gt-focus-ring`, `--gt-sched-*`,
  `--gt-status-*`). It must be declared in every theme scope, or a nested scope keeps the outer theme's value.
- **Fill**: a solid background that carries a label. **On-fill**: the label's colour.
- **Raised**: a surface above the page (menu, popover, dialog, toast). On dark it steps lighter instead of
  casting a shadow.

## 4. The green

| | Landing today | Chosen | Quieter |
|---|---|---|---|
| Card / canvas | `#14291F` / `#0C1F18` | `#161E1A` / `#0E1612` | `#191D1B` / `#111513` |
| Saturation (OKLCH chroma) | 0.033 | 0.014 | 0.007 |
| Brand green `#018156` against the card | 3.13:1 | 3.46:1 | 3.47:1 |
| Error red `#DC2626` against the card | 3.18:1 | 3.52:1 | 3.53:1 |
| Link `#6D9BFF` on the card | 5.69:1 | 6.30:1 | 6.31:1 |
| Success tint `#163527` against the card | 1.15:1 | 1.27:1 | 1.28:1 |

The landing green is a brand surface for a page people glance at. As an all-day surface it tints everything on
it, and red and amber sit on their complement. The chosen ramp is still green beside a neutral grey (hue 165°;
`#018156` is 161°), the canvas is not near-black, and body text is `#E3EAE6`, not white (13.9:1 on a card;
white would be 17.0:1 and appears to glow for some readers). Changing the ramp later means changing its twelve
values and nothing else. Nobody has used it for a working day yet.

## 5. Tokens

### 5.1 Why some colours split in two

On the dark card, text needs a luminance of at least 0.23 (4.5:1 against the card); a fill carrying a white
label needs at most 0.18 (4.5:1 against white). No colour is both. In light, `#018156` happened to be both
(4.9:1 each way). So every colour used today as both a fill and a text colour becomes two tokens: the fill, and
a `-text` token. Today the primary green is used as a `color`, `fill` or `stroke` 103 times and the error red 52
times.

The primary button follows the same sum. White on `green-400` is 3.4:1, so on dark the button is `green-400`
with `night-950` ink (5.7:1). It stands 5.0:1 off a card (`green-500` was 3.5:1), and its hover goes lighter
(`green-300`, ink 8.0:1), as a hover should on dark. Red, blue and the avatar fills keep white labels, so the
primary's label needs its own token (`--gt-on-primary`) apart from everyone else's (`--gt-on-fill`).

### 5.2 New primitives (18)

| Token | Value | Used for |
|---|---|---|
| `--gt-night-50` | `#E3EAE6` | primary text |
| `--gt-night-100` | `#BEC6C2` | secondary text |
| `--gt-night-200` | `#9EA7A3` | tertiary text, control border on hover |
| `--gt-night-400` | `#79837E` | control border |
| `--gt-night-500` | `#515B56` | strong border, chart axis and context series |
| `--gt-night-600` | `#3D4642` | border, the ring on menus and dialogs |
| `--gt-night-700` | `#2F3834` | subtle border, the ring on cards, chart grid, skeleton shine |
| `--gt-night-750` | `#242C28` | raised surface |
| `--gt-night-800` | `#1D2521` | muted surface (hover row), skeleton base |
| `--gt-night-850` | `#161E1A` | surface (cards) |
| `--gt-night-900` | `#0E1612` | canvas, sunken wells, text on the inverse surface |
| `--gt-night-950` | `#09100D` | the label on the dark primary fill |
| `--gt-red-300` | `#F98F87` | error text |
| `--gt-amber-300` | `#F0BA59` | warning text |
| `--gt-amber-400` | `#E19B34` | chart series 4 |
| `--gt-purple-300` | `#CC9CE1` | purple text |
| `--gt-purple-400` | `#B276CD` | chart series 3 |
| `--gt-purple-600` | `#7D3C98` | today's `--gt-purple` value, kept for avatar 4 |

The night ramp is OKLCH hue 165, chroma 0.014 (less on the text steps), lightness 0.93, 0.82, 0.72, 0.60, 0.46,
0.385, 0.33, 0.285, 0.255, 0.225, 0.19, 0.165.

`preview.html` declares `--gt-red-600`, `--gt-red-700` and `--gt-amber-600` as shorthand for its own rules.
They are not added: the status solids stay the literals they are today (`--gt-error: #DC2626`,
`--gt-warning: #B26A00`).

### 5.3 New aliases (9)

| Token | Light (same pixels as today) | Dark | Why |
|---|---|---|---|
| `--gt-surface-raised` | `gray-0` | `night-750` | Shadows barely show on dark; raised surfaces step lighter. |
| `--gt-surface-inverse` | `gray-900` | `night-50` | The tooltip's fill, today hard-wired to `--gt-gray-900`. |
| `--gt-on-fill` | `gray-0` | `gray-0` | The label on a red, blue, neutral, avatar or success fill. |
| `--gt-on-primary` | `gray-0` | `night-950` | The label on a `--gt-primary` fill: the primary button, a selected day, a selected chip, a checked box. |
| `--gt-primary-text` | `green-500` | `green-300` | Green text, icons and ghost buttons. |
| `--gt-error-hover` | `#B91C1C` | `#B91C1C` | The danger button's hover. Today it borrows `--gt-error-text`, which turns light on dark. |
| `--gt-focus-ring-gap` | `gray-0` | `night-850` | The focus ring's inner gap, today hard-wired to white. |
| `--gt-focus-ring-color` | `blue-500` | `blue-300` | 6.3:1 on a card. `--gt-focus-ring` and `--gt-focus-ring-tight` both read it. |
| `--gt-skeleton-base` | `gray-100` | `night-800` | `_skeleton.scss` paints its block with the Sass `$background`. |

`--gt-text-inverse` keeps its light value and turns `night-900` in dark: it now means "text on the inverse
surface" only, never "a label on a fill".

Amendments E and F add eleven more, amendment G one and amendment H two.

### 5.4 Existing aliases: their dark values

| Token | Dark | Contrast |
|---|---|---|
| `--gt-canvas`, `--gt-surface-sunken` | `night-900` | |
| `--gt-surface` | `night-850` | |
| `--gt-surface-muted` | `night-800` | |
| `--gt-text-primary` | `night-50` | 13.9:1 card, 11.7:1 raised |
| `--gt-text-secondary` | `night-100` | 9.8:1 card |
| `--gt-text-tertiary` | `night-200` | 6.9:1 card, 5.8:1 raised |
| `--gt-text-inverse` | `night-900` | 15.0:1 on the inverse surface |
| `--gt-text-link` | `blue-300` | 6.3:1 card, 5.3:1 raised |
| `--gt-border-subtle` / `--gt-border` / `--gt-border-strong` | `night-700` / `night-600` / `night-500` | decorative |
| `--gt-border-control` / `--gt-border-control-hover` | `night-400` / `night-200` | 4.3:1 card, 3.7:1 raised |
| `--gt-primary` | `green-400` | `night-950` ink 5.7:1; 5.0:1 against a card |
| `--gt-primary-hover` | `green-300` | `night-950` ink 8.0:1 |
| `--gt-primary-soft`, `--gt-success-soft` | `#163527` | `green-300` on it 5.6:1 |
| `--gt-success-text` | `green-300` | 7.1:1 card |
| `--gt-warning-soft` / `--gt-warning-text` | `#3E2D10` / `amber-300` | 7.5:1 |
| `--gt-error-soft` / `--gt-error-text` | `#47211E` / `red-300` | 6.2:1; 7.5:1 on a card |
| `--gt-info-soft` / `--gt-info-text` | `#1D2D4C` / `blue-200` | 7.7:1 |
| `--gt-purple` / `--gt-purple-soft` | `purple-300` / `#382541` | 6.2:1 |
| `--gt-gold-text` / `--gt-gold-soft` | `--gt-gold` / `#3B3212` | 8.1:1 |
| `--gt-scrim` | `rgba(3, 8, 6, 0.66)` | |
| `--gt-skeleton-shine` | `night-700` | |
| `--gt-chart-1` … `--gt-chart-4` | `green-400`, `blue-300`, `purple-400`, `amber-400` | 5.0, 6.3, 5.2, 7.2:1 against a card |
| `--gt-chart-context`, `--gt-chart-axis` | `night-500` | |
| `--gt-chart-grid` | `night-700` | |
| `--gt-chart-early` | `green-200` | |
| `--gt-chart-wash` | `rgba(31, 158, 119, 0.16)` | |
| `--gt-shadow-card` | `0 0 0 1px` `night-700` | a ring: card and canvas are 1.08:1 apart |
| `--gt-shadow-hairline` | `0 0 0 1px rgba(255, 255, 255, 0.06)` | |
| `--gt-shadow-hover` | `0 2px 12px rgba(0, 0, 0, 0.4)` | |
| `--gt-shadow-pop` | `0 0 0 1px` `night-600` `, 0 8px 24px rgba(0, 0, 0, 0.5)` | |
| `--gt-shadow-modal` | `0 0 0 1px` `night-600` `, 0 20px 60px rgba(0, 0, 0, 0.6)` | |

Unchanged in dark: every primitive, the status solids, `--gt-gold`, `--gt-ucsc-blue`, `--gt-opacity-disabled`,
the six avatar fills (white initials still pass), `--gt-new-dot`, every `--gt-dark-*` and `--gt-mkt-*`. The
`--gt-status-*` fills follow the chart slots and solids they read; `--gt-sched-now` follows `--gt-primary`.

### 5.5 Aliases re-pointed in light, same value

These name a primitive where they mean an alias, so they would not follow the theme.

| Token | Today | Becomes |
|---|---|---|
| `--gt-sched-ta-text` | `green-700` | `--gt-success-text` |
| `--gt-sched-lecture-soft` | `gray-100` | `--gt-surface-sunken` |
| `--gt-sched-lecture-text`, `--gt-sched-oh-text` | `gray-700` | `--gt-text-secondary` |
| `--gt-sched-review-soft` | `rgba(125, 60, 152, 0.12)` | `--gt-purple-soft` |
| `--gt-purple` | `#7D3C98` | `--gt-purple-600` |
| `--gt-chart-3`, `--gt-avatar-4` | `--gt-purple` | `--gt-purple-600` |
| `--gt-focus-ring`, `--gt-focus-ring-tight` | `gray-0`, `blue-500` | the two focus tokens of §5.3 |
| `--gt-border-control-hover` | `gray-600` | `--gt-text-tertiary` |

`--gt-chart-3` and `--gt-avatar-4` read `--gt-purple-600` in light; `--gt-chart-3` reads `purple-400` in dark and
`--gt-avatar-4` stays `purple-600`. `lib/__tests__/avatarColors.test.ts` keeps pinning `#7D3C98`.

### 5.6 How the files are laid out

`preview.html`'s first rules are the reference.

- **`styles/tokens/colors.css`** holds, in this order:
  1. `:root { … }`: the primitives, the status solids, `--gt-gold`, `--gt-ucsc-blue`, `--gt-opacity-disabled`,
     `--gt-dark-*`. Nothing here changes with the theme.
  2. `:root, [data-theme="light"] { color-scheme: light; … }`: every alias with its light value.
  3. `[data-theme="dark"] { color-scheme: dark; … }`: the same aliases with their dark values.
  4. `:root, [data-theme] { … }`: the aliases of aliases (`--gt-focus-ring`, `--gt-focus-ring-tight`, every
     `--gt-sched-*`, every `--gt-status-*`, `--gt-new-dot-ring`), declared once so that each scope resolves them
     again.

  Blocks 2 and 3 have the same specificity on `<html>` (`:root` and `[data-theme="dark"]` are both one
  class-level selector), so **the dark block must come after the light block**. A test asserts the order.
- **`styles/tokens/spacing.css`** keeps the shadows, under `:root, [data-theme="light"]`, followed by a
  `[data-theme="dark"]` block with §5.4's shadow values and `--gt-shadow-edge` (amendment B). They cannot live in
  `colors.css`'s dark block: `main.tsx` imports `spacing.css` after `colors.css`, so its `:root` would win on
  `<html>`.
- **`index.css`** loses its `color-scheme: light` pin; each theme block sets `color-scheme`. Its comment keeps the
  lesson: every form control and scrollbar now follows the theme, so a control must set its own background and
  colour from tokens.

## 6. The kit (`frontend/src/components/`)

The kit is close to ready and goes first: its changes are the worked examples for every feature folder.

- **Labels on fills** (13 uses of `--gt-text-inverse` in 8 stylesheets):
  - `--gt-on-primary` on a green fill: `Button` primary, `DatePickerField` selected day, `FilterChip` selected,
    `Checkbox` checked mark.
  - `--gt-on-fill` on every other fill: `Button` danger, `CountBadge`, `Avatar`, and the five solid `Badge`
    variants (success, warning, error, info, neutral). A solid success badge keeps `--gt-success` with a white
    label.
  - `Tooltip`: the fill becomes `--gt-surface-inverse`; the text stays `--gt-text-inverse`.
- **Danger hover**: `--gt-error-hover`.
- **Solid warning badge**: it fills with `--gt-warning-text`, which flips; it fills with `--gt-amber-700` instead
  (constant by intent, marked as in §9).
- **Skeleton** (`styles/_skeleton.scss`): `--gt-skeleton-base` and `--gt-skeleton-shine`.
- **Raised surfaces**: Modal, Drawer, Popover, Menu, Toast and the DatePickerField calendar paint
  `--gt-surface-raised`.
- The kit's remaining 33 ramp references and 12 literal lines are each classified by decision 5: an alias, or a
  primitive marked as constant by intent.

## 7. The feature stylesheets

This is most of the work: 172 stylesheets outside `styles/` and `features/landing/`, 40 of them in `components/`.

### 7.1 One-meaning Sass variables: swapped where they are used

| Variable | Uses | Becomes |
|---|---|---|
| `$text-primary` / `$text-secondary` / `$text-tertiary` | 271 / 164 / 174 | `var(--gt-text-primary)` / `-secondary` / `-tertiary` |
| `$border-color` | 188 | `var(--gt-border)` |
| `$background` | 87 | `var(--gt-canvas)` |
| `$primary-hover` | 58 | `var(--gt-primary-hover)` |
| `$button-secondary` | 6 | `var(--gt-border)` (same value) |

A script makes this change and skips any line where the variable sits inside a Sass function; those lines are
handled by hand (§7.3). The handoff suggested redefining the variables in `_colors.scss` instead. Swapping at the
use site gives the same result without changing the landing page, which reads the same variables 87 times, and
leaves `_colors.scss` as the landing page's palette. `design-adherence.mjs`'s hex exemption for `_colors.scss`
therefore stays.

### 7.2 Two-meaning variables: by property, then by eye

- **`$white`** (241 uses): a background is `--gt-surface`, or `--gt-surface-raised` inside a menu, popover,
  dialog or toast. A text colour is `--gt-on-primary` on a green fill, `--gt-on-fill` on any other fill, and
  otherwise the text alias it means.
- **`$primary-color`** (262) and `var(--gt-primary)`: backgrounds and borders stay `--gt-primary`; `color`,
  `fill` and `stroke` become `--gt-primary-text`.
- **`$error-color`** (86) and `var(--gt-error)`: the same split, with `--gt-error-text`.
- **`$accent-color`** (20): `--gt-accent` as a fill, `--gt-text-link` as text.
- **`$text-dark`** (8): `--gt-text-primary` (moves `#212B36` to `#303030`, §8.2).
- **`$disabled-bg`** (10) and **`$button-secondary-hover`** (4): `--gt-border-strong` (moves `#CCCCCC` to
  `#BDBDBD`, §8.2).
- `--gt-text-inverse` used as a label in features (17 `color:` uses): `--gt-on-primary` or `--gt-on-fill`.

### 7.3 Colour maths, literals and ramp steps

| Debt | Count | Becomes |
|---|---|---|
| `rgba($var, a)` | 79 | The matching `-soft` token where the result is that tint; otherwise `color-mix(in srgb, var(--x) N%, transparent)`. Sass cannot do maths on `var()`. |
| `darken()` / `color.adjust()` | 10 | The next token up: `--gt-border-strong`, `--gt-primary-hover`, `--gt-success-text`. |
| Hex literals | 110 lines in 29 files | A token, or the existing file-level ledger comment where the colour is constant by intent. |
| Other `rgb()` / `rgba()` | 168 lines in 49 files (79 of them the `rgba($` above) | Mostly shadows and scrims: the shadow and scrim tokens. |
| Direct ramp steps | 200 in 52 files (33 in the kit) | An alias, unless constant by intent (§9). `gray-0` as a background (43) is `--gt-surface`. |
| Inline `style` colours in TSX | 14 | A class, or a `var(--gt-*)` string. |
| Chart colours in TSX | 3 files | `var(--gt-chart-*)` / `var(--gt-status-*)` strings (§10, trap 6). |

## 8. Proving light did not move

### 8.1 The light-diff

A dev script, `frontend/scripts/light-diff.mjs`, with a test under `scripts/__tests__/`:

1. Builds the app's CSS at a base revision (default `origin/beta`) and at the working tree.
2. In both, replaces every `var(--gt-*)` with its light value, resolved from the light scope of the token files at
   the same revision (aliases of aliases included, to a fixed point).
3. Normalises colour spelling: hex case and length, `rgb()` and `rgba()` against hex, and `color-mix(in srgb, X
   N%, transparent)` against the `rgba()` it computes, rounded to the nearest 8-bit channel and to two decimals of
   alpha.
4. Prints every declaration whose resolved value differs, keyed by selector and property, and exits non-zero when
   there is one that is not on an allow list passed as an argument.

It cannot see colours set from TypeScript (charts, inline styles), so those are checked by unit tests on the
values the components pass, and by the screenshots below. Every stage of the build runs the light-diff; the
foundation stage proves the tool on its own diff.

Screenshots, once before the pull request, in light, on `beta` and on the branch, at 1280 and 390 wide: every
kit preview card, and Home (student and instructor), a project page, the scrum board, Messages, Schedule,
Settings, Login and sign-up. Any difference is either on §8.2's list or a bug.

### 8.2 Light changes the maintainer approved

| What | Where | From → to |
|---|---|---|
| Chart palettes | `Roster/PieCharts.tsx`, `Stats/ProjectMembershipChart.tsx`, `TSRS/ContributionsTab.tsx` | `#F59E0B`, `#EF4444`, `#8B5CF6`, `#EC4899` and the like → `--gt-chart-*` / `--gt-status-*` |
| Dark text | 8 uses of `$text-dark` | `#212B36` → `#303030` (`--gt-text-primary`) |
| Disabled and secondary-hover greys | 14 uses of `$disabled-bg`, `$button-secondary-hover` | `#CCCCCC` → `#BDBDBD` (`--gt-border-strong`) |

Amendment A adds the ten colour-maths lines, amendment D the features' red and blue text, amendment G the
leftover one-off colours, amendment H a few hidden states and amendment I three faded texts. The pull request lists
each changed declaration. Any other light change found on the way stops the build and goes to the maintainer.

## 9. The lint rule

`npm run lint:design` (`scripts/design-adherence.mjs`) gains a fifth check, a hard rule once this work is done.
In every `.scss`, `.css`, `.ts` and `.tsx` file under `features/`, except `features/landing/`, it fails on:

- a Sass colour variable from `_colors.scss`;
- a Sass colour function: `rgba($`, `rgb($`, `darken(`, `lighten(`, `color.adjust(`, `color.scale(`, `mix(`;
- a direct ramp step, `var(--gt-(gray|green|blue|night|red|amber|purple)-N)`, unless its line carries a
  `theme-constant:` comment naming why (`/* theme-constant: white initials on an avatar */`);
- a raw `rgb()` or `rgba()` colour, unless the file carries a ledger marker, as hex already works;
- a `[data-theme` selector in a stylesheet (amendment C).

The hex check is unchanged. While the build runs, the same counter reports per folder, so each stage can show its
folder reaching zero; there is no committed baseline file, because the rule ships at zero.

## 10. Switching

- **Boot script.** A few inline lines in `index.html`, in `<head>` before any stylesheet. Read
  `localStorage['gt-theme']` inside a `try` (storage can throw); `light` and `dark` are themselves, anything else
  is `system`. Resolve `system` with `matchMedia('(prefers-color-scheme: dark)')`. If the path is `/` or
  `/contact`, the theme is `light`. Set `data-theme` on `<html>` and the `theme-color` meta. Inline, so no light
  flash; the site's CSP has no `script-src` today, and if one is added it needs this script's hash.
- **`lib/theme.ts`.**
  ```ts
  export type ThemeMode = 'system' | 'light' | 'dark';
  export type Theme = 'light' | 'dark';
  export const THEME_STORAGE_KEY = 'gt-theme';
  export function getThemeMode(): ThemeMode;
  export function setThemeMode(mode: ThemeMode): void; // stores the mode (in a try) and applies it
  export function getTheme(): Theme;                   // what <html> shows now
  export function startThemeSync(): () => void;       // called once from main.tsx
  export function useThemeMode(): [ThemeMode, (mode: ThemeMode) => void];
  export function useForceLightTheme(): void;          // the landing and contact pages
  ```
  `startThemeSync` listens for the media query changing while the mode is `system`, and for the `storage` event
  so two tabs agree. `useThemeMode` reads through `useSyncExternalStore`. `useForceLightTheme` holds `<html>` at
  light from a layout effect while its page is mounted, and restores the resolved theme when it unmounts; while
  it holds, the sync applies nothing. The module's resolution and the boot script's are tested against the same
  cases.
- **Settings.** `lib/openSettings.ts`'s `SettingsSection` gains `'general'`. The General section, second in the
  list, holds one control, "Theme", a SegmentedControl of System, Light and Dark, applied at once with no Save.
  `SettingsRedirect` accepts `/app/settings/general` too; a link with no section keeps opening Profile.
- **Public pages.** `LandingPage` and `ContactPage` call `useForceLightTheme()` and render with
  `data-theme="light"` on their root element. The attribute covers the first frame; holding `<html>` covers the
  portals (Modal, Drawer, Popover, Toast, Tooltip render outside the route element and follow `<html>`). A test
  opens a dialog on each page with the mode set to dark and checks it is light.
- **`theme-color`.** One `<meta name="theme-color">` whose content the boot script and the module set: `#EEEEEE`
  in light, `#0E1612` in dark. Media-query variants would follow the OS, not the setting.

## 11. Traps

1. **The landing page reads the app's Sass variables** (87 uses). With the use-site swap (§7.1) it never sees a
   `var()`, but it does read `--gt-*` aliases directly, so it is light only because of §10's holding. That lands
   before the dark block.
2. **Portals** follow `<html>`, not the route element (§10, public pages).
3. **`--gt-text-inverse` changes meaning.** Any use left as a label on a fill turns dark on green in dark.
4. **Tests pin values.** `scripts/__tests__/design-tokens.test.mjs` asserts the token build;
   `lib/__tests__/avatarColors.test.ts` pins the landing's hex copies to `--gt-avatar-1…6`.
5. **Shadows load after colours** (§5.6): their dark values go in `spacing.css`.
6. **recharts takes colours as props.** A `var(--gt-chart-1)` string works for SVG `fill` and `stroke`; anything
   that parses a colour in script (gradients, opacity maths) does not. Each chart is checked.
7. **Images drawn for a light page**: nine assets under `src/assets/` and `public/gt2bulb.svg`. The wordmark, the
   eye icons and `Arrow.svg` are checked on `#161E1A`; a one-colour icon uses `currentColor`.
8. **Class banners** (`lib/classBannerGradients.ts`) are dark in both themes; on the dark canvas their edge
   disappears, so they take the card ring.
9. **The auth pages sit on a dark animated gradient** (`GradientBackGroundWrapper`) in both themes; their cards are
   checked against it in dark.
10. **Dark ink on the primary is a second label colour.** Every `--gt-primary` fill takes `--gt-on-primary`; white
    left on the dark green is 3.4:1.
11. **The word "preview"** already means "View class as student" (`previewContext`); nothing in this work uses it.
12. **Emails are separate**, with their own dark rules on `#14291F`; untouched.

## 12. Delivery

One branch, `feat/dark-theme`, from `origin/beta`; one pull request into `beta`. The build runs in stages, each
checked by script (the gates, the light-diff, the lint counter) before the next starts:

1. Foundation: tokens (§5), the kit (§6), the light-diff tool and the lint counter, `useForceLightTheme`.
2. The scripted swap (§7.1).
3. The feature folders (§7.2–7.3), in parallel by folder; with them, the dark block, the boot script, `lib/theme.ts`
   and the Settings control (§10).
4. The design system (§13).
5. A dark sweep of every screen, by folder, at 1280 and 390 wide.
6. One whole-branch review, with repairs, then the screenshots of §8.1, then the pull request.

How the stages are run (agents, models, the Zeroshot graph) is the implementation plan's business, agreed at
gate 2. This spec is committed in the same pull request. The pull request carries the `needs-prod-sql` label only
if it adds SQL, which it does not.

## 13. Design system

`scripts/design-system/tokens.mjs`'s `buildTokens` reads the light and dark blocks and lists two themes
(`tokensCss` already writes a `[data-theme]` block per theme); `scripts/__tests__/design-tokens.test.mjs` follows.
Kit previews render in both themes, and the guides gain a short "Themes" section: primitives are constant,
aliases flip, labels on fills use `--gt-on-fill` or `--gt-on-primary`, raised surfaces step lighter.
`docs/agents/frontend.md` gains the rules of §2, §9 and §10, and AGENTS.md's "Shared UI components" gotcha a line
on labels on fills and the lint rule. `design:build`,
`design:test` and `design:check` pass. **Publishing to the Design System artifact waits for the maintainer.**

## 14. Acceptance

- The frontend gates pass: `npm run lint`, `lint:design`, `build`, `test:coverage`.
- Light: the light-diff against `beta` prints only §8.2's list; the screenshots of §8.1 differ only there.
- Dark: every pair in `preview.html`'s contrast table (30 pairs) passes in the app, read from computed styles; any
  text changed in the sweep is read the same way.
- No Sass colour variable, Sass colour function, raw colour or unmarked ramp step under `features/` outside
  `features/landing/` (§9 passes at zero).
- System follows an OS change while the app is open; a forced choice survives a reload; two tabs agree; no flash
  of the wrong theme on load, on any route.
- The landing and contact pages are light under every setting, their dialogs included; the auth and sign-up pages
  follow it.
- Kit cards exist in both themes in the design-system build.
- The entry chunk stays lean: `lib/theme.ts` is small and imports no page.

## 15. Not in this work

Retiring `--gt-dark-*` and Modal `tone="dark"`; dark emails; a per-account preference; a theme for the landing and
contact pages; checking other browsers than Chromium and colour-vision deficiency (worth a later pass); how the
palette feels over a long session.

## Appendix A. Counts

Re-run on `beta` at `2a023cb6` on 2026-12-17, from `frontend/src`, over the file list
`git ls-files '*.scss' '*.css' | grep -v -E '^styles/|^features/landing/'`. They match the handoff.

| What | Count |
|---|---|
| Stylesheets | 172 (40 in `components/`) |
| Stylesheets that `@use '@styles/index.scss'` | 107 |
| Sass colour variables | 1,579 uses in 80 files |
| Per variable | `$text-primary` 271, `$primary-color` 262, `$white` 241, `$border-color` 188, `$text-tertiary` 174, `$text-secondary` 164, `$background` 87, `$error-color` 86, `$primary-hover` 58, `$accent-color` 20, `$disabled-bg` 10, `$text-dark` 8, `$button-secondary` 6, `$button-secondary-hover` 4 |
| `rgba($` | 79 |
| `darken()` / `color.adjust()` | 10 |
| Hex literal lines | 110 in 29 files |
| `rgb()` / `rgba()` lines | 168 in 49 files |
| Direct ramp steps (gray, green, blue) | 200 in 52 files |
| Primary green as `color` / `fill` / `stroke` | 103 |
| Error red as `color` / `fill` / `stroke` | 52 |
| `--gt-text-inverse` in the kit | 13 |
| Inline `style` colours in TSX | 14 |
| Sass colour variables in `features/landing/` | 87 |

## Amendments

- **2026-12-17.** §13 asks for a line in AGENTS.md's "Shared UI components" gotcha. On `beta` that gotcha has moved
  to `docs/agents/frontend.md`, so the theme rules go there only and AGENTS.md is unchanged.
- **2026-12-17, A. Colour maths moves light a little.** The ten `darken()` / `color.adjust()` lines of §7.3 cannot
  keep their exact light value as tokens. The maintainer approved these moves, which join §8.2's list:

  | Where | Property | Today | Becomes |
  |---|---|---|---|
  | `EditProjectModal.scss:257`, `InterestForm.scss:199`, `AssignmentEditorModal.scss:198`, `CreateAssignmentModal.scss:196`, `Assign.scss:36`, `ControlBar.scss:68` (a darkened `$border-color`) | `border-color` | `#B4B4B4` to `#C6C6C6` | `--gt-border-strong` (`#BDBDBD`) |
  | `StaffingTable.scss:123` (a darkened `#e5e7eb`) | `border-color` | `#C8CCD5` | `--gt-border-strong` (`#BDBDBD`) |
  | `StaffingTable.scss:39` (a darkened `#f7f8fa`) | row hover `background` | `#EEF0F4` | `--gt-surface-sunken` (`#EEEEEE`) |
  | `StudentAssignmentsTable.scss:165` (an adjusted `$primary-color`) | hover `background-color` | `#016D49` | `--gt-primary-hover` (`#016547`) |
  | `Roster.scss:72` (a darkened `$success-color`) | `color` | `#014E34` | `--gt-success-text` (`#016547`) |

  The rest of §7.3 keeps light exact. `rgba($x, a)` becomes `color-mix(in srgb, var(--x) <a × 100>%, transparent)`;
  a `-soft` token replaces it only where the token's light value is the same colour. A shadow with no token of the
  same value keeps its value, under the file's ledger comment.
- **2026-12-17, B. A token for the edges the dark canvas hides.** `--gt-shadow-edge` sits in `spacing.css` with the
  other shadows: `0 0 0 0 transparent` in light, `0 0 0 1px var(--gt-night-700)` in dark. Trap 8's class banners and
  trap 9's auth cards take it, and so does any surface whose edge vanishes in the dark sweep. It composes with other
  shadows in one `box-shadow` list. The light-diff treats a shadow layer that resolves to `0 0 0 0 transparent` as
  no layer, so adding the token moves nothing in light.
- **2026-12-17, C. No theme selectors in feature stylesheets.** §9's rule also fails on a `[data-theme` selector in a
  `.scss` or `.css` file under `features/`, except `features/landing/`. A colour that must differ in dark comes from
  a token, so each theme's values stay in the token files; a token this spec lacks is a dated amendment here.
- **2026-12-18, D. The features' red and blue text moves in light.** §7.2 sends the features' red text to
  `--gt-error-text` and their `$accent-color` text to `--gt-text-link`. Both tokens already had a darker light
  value on `beta`, so following §7.2 changes light. The maintainer approved these moves, which join §8.2's list:

  | Where | Property | Today | Becomes |
  |---|---|---|---|
  | 58 uses of `$error-color` and `var(--gt-error)` in 37 stylesheets under `features/` | `color` | `#DC2626` | `--gt-error-text` (`#B91C1C`) |
  | `StudentListItem.scss:143` (`$accent-color`) | `color` | `#2771FF` | `--gt-text-link` (`#1B57D6`) |

  On white, the red goes from 4.8:1 to 6.5:1 and the blue from 4.3:1 to 6.2:1. Borders and fills keep `--gt-error`
  and `--gt-accent`. The kit does not move: an icon there that is `--gt-error` or `--gt-success` today keeps that
  light value.
- **2026-12-18, E. Five tokens the dark kit needed.** Seen in both themes, the kit needed these in dark, and the
  maintainer approved them. Each keeps today's light value, so light does not move:

  | Token | Light | Dark | Used for |
  |---|---|---|---|
  | `--gt-fill-quiet` | `gray-100` | `rgba(255, 255, 255, 0.06)` | the secondary button, neutral chips and counts, the tracks of segments, tabs and progress bars, quiet hovers |
  | `--gt-fill-selected` | `gray-0` | `rgba(255, 255, 255, 0.1)` | the selected segment or tab, over its quiet track |
  | `--gt-success-icon` | `--gt-success` | `green-300` | a success icon, such as a toast's |
  | `--gt-error-icon` | `--gt-error` | `red-300` | an error or delete icon |
  | `--gt-chart-context-line` | `gray-400` | `night-400` | a context series drawn as a thin line: the stat card's sparkline |

  The two fills are translucent in dark, so they step lighter on a card and on a raised surface alike, where
  `--gt-canvas` and `--gt-surface-sunken` step darker. A feature's own chip, count, track or quiet hover takes
  `--gt-fill-quiet` too; a well that is meant to sink keeps `--gt-surface-sunken`. On a raised surface in dark the
  status solids are 2.92:1 (green) and 2.97:1 (red), so status icons take the icon tokens, which are 6:1 there.
  `--gt-chart-context` keeps §5.4's `night-500`. That is 2.4:1 on a card, too faint for a thin line, so the
  sparkline has its own token at 4.3:1.
- **2026-12-18, F. Six more tokens for the kit in dark.** Hovering the kit, and putting it on raised surfaces, showed
  more colours that sank or faded, and the maintainer approved these. Each keeps today's light value, so light does
  not move:

  | Token | Light | Dark | Used for |
  |---|---|---|---|
  | `--gt-fill-hover` | `gray-50` | `rgba(255, 255, 255, 0.05)` | a hovered row on a raised surface: a menu's rows, a list in a panel |
  | `--gt-surface-raised-hover` | `gray-100` | `night-700` | a raised control, hovered or open: the header's bell |
  | `--gt-primary-soft-hover` | `green-100` | `#1C4232` | a pressed button, hovered |
  | `--gt-warning-icon` | `--gt-warning` | `amber-300` | a warning icon, such as the amber stat card's |
  | `--gt-segment-count` | `--gt-text-tertiary` | `night-100` | the count beside a segment's label |
  | `--gt-fill-inset` | `gray-100` | `rgba(0, 0, 0, 0.16)` | the pill behind the selected tab's count |

  In dark a hover steps lighter, except on the danger button (§5.3). `--gt-surface-muted` is lighter than a card but
  darker than a raised surface, so a feature's rows in a menu, popover or panel take `--gt-fill-hover`, the
  notifications list among them; rows on a card keep `--gt-surface-muted`. The header's search box and profile
  button match the bell: `--gt-surface-raised`, and `--gt-surface-raised-hover` when hovered or open. Toast stripes
  and fields' error borders take amendment E's icon tokens, because the solids are under 3:1 on a raised surface.

  The light-diff counts a declaration that `beta` does not have as a light change, and no approval can cover it; the
  one exception is a shadow that draws nothing in light, such as `--gt-shadow-edge` (amendment B). So a colour that
  differs only in dark goes into a token on a declaration that is already there.
- **2026-12-19, G. The leftover one-off colours take the kit's.** With the features on the tokens, some labels,
  buttons and messages still wrote their own colours, because no token has the same light value. On dark most of them
  are hard to read: dark text on a dark card, or light text on a box that stays pale. The maintainer approved moving
  them to the kit's colours. Light shifts a little, and these moves join §8.2's list:

  | Where | Today | Becomes |
  |---|---|---|
  | green labels (active, enrolled, registered), the Invited button, the success messages of My Classes, Join class and Forgot password | greens of their own | `--gt-success-soft`, `--gt-success-text` |
  | blue labels (complete, closed, the dashboard's active) | `#DCE8F5`, `#1E5BB8` | `--gt-info-soft`, `--gt-info-text` |
  | amber labels (waitlisted, manual, owner), and the body of a health card in the warning tier | ambers of their own, `#FDF3DC` | `--gt-warning-soft`, `--gt-warning-text` |
  | red labels and text (dropped, denied, Remove, Unsend, the instructor Home's count badge, a failed request), and Delete class | reds of their own | `--gt-error-soft`, `--gt-error-text` |
  | grey text on the roster, the Assign page, the TSR view and the TA card's attendance buttons | `#6B7280`, `#7A7A7A` | `--gt-text-tertiary` |
  | the closed assignment button, and an assignment card while it is tapped | `#F3F3F3`, `#F5F5F5` | `--gt-fill-quiet` |
  | the health list's scrollbar, and the turn-in card's divider | `#CCCCCC` | `--gt-border-strong` |
  | the student Home's round add button, and hovered | `#212121`, `#424242` | `--gt-surface-inverse` with `--gt-text-inverse`, and `--gt-text-secondary` |

  A green label takes the success pair, not the primary one: the two fills are the same, but in light the success
  text is 6.3:1 on it and the primary text 4.3:1. The borders of the success messages and of Delete class are tints of
  `--gt-success` and `--gt-error`.

  One more token, with light unchanged: `--gt-ucsc-blue-text` is `--gt-ucsc-blue` in light and `#8FBCE0` in dark. The
  scrum board's research tag takes it for its text and for its fill at 10% (7.0:1 in dark).

  The four `color-scheme: light` lines on the final-review fields are gone. The theme block on `<html>` already sets
  the scheme and the fields inherit it, so in light they stay light even on a computer set to dark.

  These keep their own colour in both themes: the amber bars, the health cards' amber and brick-red headers, the
  owner and roster-missing icons, the light greys `#9CA3AF` and `#9A9A9A`, the purple badge's fill, the sidebar's
  count badge, the preview banner and the TA card's late amber. In dark each is readable, or no weaker than it is in
  light today. The Assistant cards keep theirs too, because they appear only on the landing page.

  The light-diff's approved list can now also name a removed declaration, by its file, its property and the value it
  had; an added one still cannot be approved. `--paths` now stops on a path that neither tree has.
- **2026-12-19, H. What the dark sweep left open.** Reading every screen in dark found text still under 4.5:1, and
  four states that nobody could see in either theme. The maintainer approved these fixes.

  With light unchanged:

  - Placeholders with no rule of their own were the browser's `#757575`, 3.1 to 3.7:1 on a dark field. A rule in
    `index.css`, for `[data-theme="dark"]` only, gives them `--gt-text-tertiary` (5.8:1 or more). It is the one theme
    selector outside the token files; amendment C's ban is on the features' stylesheets, and it stands.
  - `--gt-sidebar` is `green-500` in light, as before, and `green-800` in dark, where `--gt-primary` made the sidebar
    the brightest thing on the page. Its labels are `--gt-on-fill`, white in both themes: 10.3:1 on the dark green,
    and 6.2:1 for the group titles at 72%.
  - `--gt-primary-text-hover` is `green-700` in light and `green-200` in dark. Green text that changes only its colour
    on hover takes it, because `--gt-primary-hover` is the text's own green in dark.
  - The Board Settings fields take `--gt-surface`; the browser painted them grey in dark.

  Where light moves too:

  | Where | Today | Becomes |
  |---|---|---|
  | a hovered "TA" button in Manage TAs | its label on the neutral hover, 1.2:1 | `--gt-primary-hover` under the label |
  | the active meeting tab, and the Missing Submissions header, with keyboard focus | no ring | the focus ring, inset in the header |
  | an invalid email in Invite | the plain border | `--gt-error-icon`, and the soft red ring with focus |
  | the analytics page's checkbox | the browser's blue | `--gt-primary` |
  | the Roster's Unsend button | opacity 0.85 | 0.9 (4.8:1 in dark) |
  | the Requests avatars | `hsl(h 42% 40%)`, 3.3:1 at worst | `hsl(h 42% 33%)`, 4.7:1 at worst |

  The reset-password page imports the stylesheet that draws its card, so a reload keeps it. Three icon files that
  nothing imports any more are deleted.

  These stay as they are: the scrum board's pale docs tag, the sort icons of unsorted columns, and the three class
  and assignment dialogs painted in the page colour. The outlines of the hand-built fields (about 1.5:1 in both
  themes) are a change of their own, after this one.

  An entry of the light-diff's approved list can now name one declaration exactly, by its file, selector, property and
  both values, so an added declaration can be approved too.
- **2026-12-19, I. What the whole-branch review found.** The maintainer approved these.

  - A message being sent fades to 90%, not 60%: 4.8:1 or more in dark (was 2.8), and 4.1:1 in light (was 2.5).
  - The counts in search, on a filter and beside a group's title, are no longer faded. Both themes had some under
    4.5:1 (3.5 to 4.3:1), and every one is now 4.9:1 or more.
  - The counts in the analytics page's stacked bars keep `--gt-on-primary` on the blue segment as well as the green
    one, an exception to §5.3. Both chart fills are light in dark, and `--gt-on-fill` would be 2.7:1 on the blue.
  - The open Messages panel takes `--gt-surface-raised`, its composer too, and its hovers take `--gt-fill-hover`.
    Both tokens have the light values that were there, so light looks the same. The Messages page shares the rows and
    their menu button, and the maintainer kept the same hover there, an exception to amendment F: on a card it is
    1.15:1 in dark, where `--gt-surface-muted` is 1.08:1.
  - `/app/settings` opens Settings on Profile. On `beta` the bare address went to Home, so §10's "keeps" was wrong.
  - The boot script and `lib/theme.ts` match `/contact` in any letter case and percent-encoded, as the router does.
- **2026-12-19, J. The project showcase stays light.** `/projects` and `/projects/<project>` reached `beta` during the
  build. They are marketing pages with fixed light colours, so they follow the landing and contact pages (§10): the
  page calls `useForceLightTheme()` and carries `data-theme="light"`, and the boot script and `lib/theme.ts` know both
  paths. Without it, a reader with Dark selected got dark cards with near-black titles on a white page.
- **2026-12-19, K. Native selects and placeholders outside Chrome.** Checked in Firefox and WebKit, the theme's colours
  matched Chrome's, with two differences older than the theme. WebKit drew the hand-built selects as grey system
  buttons, without their background and border: in WebKit only, `index.css` now gives them the field's look and a
  small arrow in the text colour. A light placeholder with no rule of its own was 3.4:1 in Firefox and 2.3:1
  in WebKit: it now takes `#757575`, the grey Chrome already shows. Light in Chrome does not move.
