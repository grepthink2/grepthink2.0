# Dark theme for the app — handoff, 2026-12-17

A dark theme for the signed-in app (`/app/*`), chosen in Settings as **System / Light / Dark**. This folder holds
the palette, the tokens it needs, the order of work and the traps. `preview.html` beside this file shows the
palette on app pieces in both themes, compares three greens, and measures contrast live.

Checked against `beta` at `2a023cb6` (2026-12-17). Counts are for `frontend/src`, leaving out
`styles/` and `features/landing/`; Appendix B has the commands. The maintainer answered this handoff's seven
questions on 2026-12-17 (§10); ⚑ marks the few choices that are still the handoff's own.

## 1. Where things stand

- No dark theme has been designed or built. Two specs put it out of scope
  (`2026-10-19-shared-ui-components-design.md`, `2026-11-19-design-system-from-code-design.md`: "The app is light
  only").
- `index.css` pins `color-scheme: light`. Commits `d208d2b3` and `35f6acf8` did that after OS dark mode painted
  unstyled controls near-black and unstyled text white on white. A dark theme has to undo this on purpose (§8).
- Dark styling exists in three places, none of it a theme: the emails' `prefers-color-scheme` rules, the landing
  page's chrome (`--gt-mkt-dark #0c1f18`), and Modal `tone="dark"` with its twelve `--gt-dark-*` tokens
  (`#14291F` sheet), used only by "What's new" on the landing page.
- The design-system build can already write a `[data-theme]` block per theme (`tokensCss` in
  `scripts/design-system/tokens.mjs`), but `buildTokens` reads only `:root` and names one theme, "Light".

## 2. Decisions

1. **Green-tinted dark, at under half the landing green's saturation** (maintainer: the proposed ramp). §3 has
   the reasoning and the numbers.
2. **System, Light and Dark, with System the default for new and existing users** (maintainer). Existing users on
   a dark OS will see the app turn dark on the day this ships.
3. **The theme is an attribute, `data-theme="light|dark"` on `<html>`.** System is resolved to one of the two in
   script; CSS never reads `prefers-color-scheme` itself. One set of rules, and a nested scope can force a theme.
4. **The app, the auth pages and sign-up are themed. The landing and contact pages stay light** (maintainer:
   auth and sign-up themed). The public site has its own palette (`$mkt-*`).
5. **Primitives never change with the theme; only aliases do.** A ramp step such as `--gt-gray-800` means that
   exact colour in both themes. Component code uses aliases, and reaches for a primitive only where the colour is
   constant by intent (ink on the gold badge, white initials on an avatar).
6. **The status solids keep their value in both themes; their `-text` and `-soft` halves flip.** `--gt-error`,
   `--gt-warning`, `--gt-info` and `--gt-success` stay fills and marks with a white label.
7. **The primary green is the exception: on dark it is a lighter fill with dark ink** (maintainer). `--gt-primary`
   becomes `green-400` and its label `night-950`, through a new `--gt-on-primary`. §4 explains why.
8. **Light must not change.** Every step before the dark block lands is a refactor with identical light output.
9. **The preference is per device** (maintainer): `localStorage`, no backend change.
10. **The choice sits in a new "General" section of Settings** (maintainer). Settings has Profile, Email, Calendar
    and Apps today; General is added, and where it sits in that list is ⚑.
11. **`--gt-dark-*` and Modal `tone="dark"` are retired later** (maintainer), in favour of a nested
    `data-theme="dark"` scope. Not in this work: it changes the "What's new" sheet's colour on the landing page,
    so it gets its own small change once the dark block has shipped.

## 3. The green

The landing green is a brand surface for a page people glance at. As an all-day app surface it has three costs:

| | Landing today | Proposed (chosen) | Quieter |
|---|---|---|---|
| Card / canvas | `#14291F` / `#0C1F18` | `#161E1A` / `#0E1612` | `#191D1B` / `#111513` |
| Saturation (OKLCH chroma) | 0.033 | 0.014 | 0.007 |
| Brand green `#018156` against the card | 3.13:1 | 3.46:1 | 3.47:1 |
| Error red `#DC2626` against the card | 3.18:1 | 3.52:1 | 3.53:1 |
| Link `#6D9BFF` on the card | 5.69:1 | 6.30:1 | 6.31:1 |
| Success tint `#163527` against the card | 1.15:1 | 1.27:1 | 1.28:1 |

- **Colour cast.** A saturated green field tints everything on it. The success tint and the primary button have
  less to stand out against (green on green), and red and amber sit on their complement. The table shows the
  marks and the tint losing contrast. ("Landing today" uses the two greens the repo has; the preview extends them
  into a ramp at the same saturation for the other steps.)
- **Lightness.** The proposed canvas is no darker than the landing bar and not near-black, and body text is
  `#E3EAE6` rather than white (13.9:1 on a card, where white would be 17.0:1). Very high contrast on a very dark
  field is what makes text appear to glow for some readers.
- **Still green.** At chroma 0.014 and a hue beside the brand's (165°; `#018156` is 161°) the surfaces read as green beside a neutral gray, and
  the landing page and the app stay related.

This is design reasoning plus measured contrast. Nobody has used it for a working day yet. The maintainer chose the
proposed ramp from the preview; changing it later means changing twelve primitive values and nothing else.

## 4. Why new tokens are needed

On the proposed card, text needs a colour whose luminance is at least 0.23 (4.5:1 against the card). A fill that
carries a white label needs a luminance of at most 0.18 (4.5:1 against white). No colour is both. Light never
met this: `#018156` is 4.9:1 on white and white is 4.9:1 on it. So every colour that today is both a fill and a
text colour has to become two tokens.

The same sum decides the primary button. A lighter green cannot carry a white label (white on `green-400` is
3.4:1), so on dark the button is either the light theme's `green-500` with a hover that goes darker, or a lighter
green with dark ink. The maintainer chose the second: `green-400` with `night-950` ink is 5.7:1, the button stands
5.0:1 off a card (`green-500` was 3.5:1), and hover goes lighter (`green-300`, ink 8.0:1) as a hover should on dark.
Red, blue and the avatar fills keep their white labels, so the primary's label needs its own token.

Today, in the files counted here, a solid is used as a text, `fill` or `stroke` colour 103 times for the primary
green (`--gt-primary` or `$primary-color`) and 52 times for the error red.

## 5. Tokens

### 5.1 New primitives (18)

| Token | Value | Used for |
|---|---|---|
| `--gt-night-50` | `#E3EAE6` | primary text |
| `--gt-night-100` | `#BEC6C2` | secondary text |
| `--gt-night-200` | `#9EA7A3` | tertiary text, control border on hover |
| `--gt-night-400` | `#79837E` | control border |
| `--gt-night-500` | `#515B56` | strong border, chart axis and context series |
| `--gt-night-600` | `#3D4642` | border, the ring on menus and dialogs |
| `--gt-night-700` | `#2F3834` | subtle border, the ring on cards, chart grid, skeleton shine |
| `--gt-night-750` | `#242C28` | raised surface (menu, popover, dialog, toast) |
| `--gt-night-800` | `#1D2521` | muted surface (hover row), skeleton base |
| `--gt-night-850` | `#161E1A` | surface (cards) |
| `--gt-night-900` | `#0E1612` | canvas, sunken wells, text on the inverse surface |
| `--gt-night-950` | `#09100D` | spare, a step below the canvas |
| `--gt-red-300` | `#F98F87` | error text |
| `--gt-amber-300` | `#F0BA59` | warning text |
| `--gt-amber-400` | `#E19B34` | chart series 4 |
| `--gt-purple-300` | `#CC9CE1` | purple text |
| `--gt-purple-400` | `#B276CD` | chart series 3 |
| `--gt-purple-600` | `#7D3C98` | today's `--gt-purple` value, kept for avatar 4 |

The night ramp is OKLCH hue 165, chroma 0.014 (text steps less), lightness 0.93, 0.82, 0.72, 0.60, 0.46, 0.385,
0.33, 0.285, 0.255, 0.225, 0.19, 0.165.

### 5.2 New aliases (9)

| Token | Light (no visible change) | Dark | Why |
|---|---|---|---|
| `--gt-surface-raised` | `gray-0` | `night-750` | Shadows barely show on dark; menus and dialogs step lighter instead. |
| `--gt-surface-inverse` | `gray-900` | `night-50` | Tooltip fill, hard-wired to `--gt-gray-900` in `Tooltip.scss`. |
| `--gt-on-fill` | `gray-0` | `gray-0` | Label on a red, blue, neutral or avatar fill. `--gt-text-inverse` does this job (and `--gt-on-primary`'s) 13 times in 8 kit stylesheets, and must flip. |
| `--gt-on-primary` | `gray-0` | `night-950` | Label on a `--gt-primary` fill: the primary button, a selected day, a selected chip. |
| `--gt-primary-text` | `green-500` | `green-300` | Green text, icons and ghost buttons (§4). |
| `--gt-error-hover` | `#B91C1C` | `#B91C1C` | Danger button hover. It uses `--gt-error-text`, which turns light on dark. |
| `--gt-focus-ring-gap` | `gray-0` | `night-850` | The ring's inner gap is hard-wired to white. |
| `--gt-focus-ring-color` | `blue-500` | `blue-300` | 6.3:1 on a card; `--gt-focus-ring` and `-tight` both read it. |
| `--gt-skeleton-base` | `gray-100` | `night-800` | `_skeleton.scss` paints its block with the Sass `$background`. |

### 5.3 Existing aliases: dark values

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
| `--gt-border-subtle` / `--gt-border` / `--gt-border-strong` | `night-700` / `600` / `500` | decorative |
| `--gt-border-control` / `-hover` | `night-400` / `night-200` | 4.3:1 card, 3.7:1 raised |
| `--gt-primary` | `green-400` | `night-950` ink 5.7:1; 5.0:1 against a card |
| `--gt-primary-hover` | `green-300` | `night-950` ink 8.0:1 |
| `--gt-primary-soft`, `--gt-success-soft` | `#163527` | green-300 on it 5.6:1 |
| `--gt-success-text` | `green-300` | 7.1:1 card |
| `--gt-warning-soft` / `--gt-warning-text` | `#3E2D10` / `amber-300` | 7.5:1 |
| `--gt-error-soft` / `--gt-error-text` | `#47211E` / `red-300` | 6.2:1; 7.5:1 on a card |
| `--gt-info-soft` / `--gt-info-text` | `#1D2D4C` / `blue-200` | 7.7:1 |
| `--gt-purple` / `--gt-purple-soft` | `purple-300` / `#382541` | 6.2:1 |
| `--gt-gold-text` / `--gt-gold-soft` | `--gt-gold` / `#3B3212` | 8.1:1 |
| `--gt-scrim` | `rgba(3, 8, 6, 0.66)` | |
| `--gt-skeleton-shine` | `night-700` | |
| `--gt-chart-1` … `-4` | `green-400`, `blue-300`, `purple-400`, `amber-400` | 5.0, 6.3, 5.2, 7.2:1 against a card |
| `--gt-chart-context`, `--gt-chart-axis` | `night-500` | |
| `--gt-chart-grid` | `night-700` | |
| `--gt-chart-early` | `green-200` | |
| `--gt-chart-wash` | `rgba(31, 158, 119, 0.16)` | |
| `--gt-shadow-card` | `0 0 0 1px night-700` | a ring: card and canvas are 1.08:1 apart |
| `--gt-shadow-hairline` | `0 0 0 1px rgba(255, 255, 255, 0.06)` | |
| `--gt-shadow-hover` | `0 2px 12px rgba(0, 0, 0, 0.4)` | |
| `--gt-shadow-pop` | `0 0 0 1px night-600, 0 8px 24px rgba(0, 0, 0, 0.5)` | |
| `--gt-shadow-modal` | `0 0 0 1px night-600, 0 20px 60px rgba(0, 0, 0, 0.6)` | |

Unchanged in dark: every primitive, the status solids (`--gt-success`, `--gt-warning`, `--gt-error`, `--gt-info`,
`--gt-accent`), `--gt-gold`, `--gt-ucsc-blue`, `--gt-opacity-disabled`, the six avatar fills (white initials
still pass), `--gt-new-dot`, the `--gt-status-*` fills (they follow the chart slots and solids), and all of
`--gt-dark-*` and `--gt-mkt-*`. `--gt-sched-now` follows `--gt-primary` and gets lighter with it.

### 5.4 Aliases to re-point in light, same value

These reference a primitive where they mean an alias, so they would not follow the theme:

| Token | Today | Becomes |
|---|---|---|
| `--gt-sched-ta-text` | `green-700` | `--gt-success-text` |
| `--gt-sched-lecture-soft` | `gray-100` | `--gt-surface-sunken` |
| `--gt-sched-lecture-text`, `--gt-sched-oh-text` | `gray-700` | `--gt-text-secondary` |
| `--gt-sched-review-soft` | `rgba(125, 60, 152, 0.12)` | `--gt-purple-soft` |
| `--gt-purple` | `#7D3C98` | `--gt-purple-600` |
| `--gt-chart-3`, `--gt-avatar-4` | `--gt-purple` | `--gt-purple-600` |
| `--gt-focus-ring`, `--gt-focus-ring-tight` | `gray-0`, `blue-500` | the two new focus tokens |
| `--gt-border-control-hover` | `gray-600` | `--gt-text-tertiary` |

Aliases built from other aliases must be declared again inside each theme block, or a nested scope keeps the
outer theme's value. `tokensCss` already does this for the design-system bundle; the app's `colors.css` has to
as well (`preview.html` shows the pattern in its third rule).

## 6. What the feature stylesheets need first

This is most of the work. Of 172 stylesheets, the 40 in `components/` are close; the features are not.

| Debt | Size | What to do |
|---|---|---|
| Sass colour variables (`_colors.scss`) | 1,579 uses in 80 files | See below. |
| `rgba($var, a)` | 79 | Sass cannot do maths on `var()`. Use the matching `-soft` token, or `color-mix(in srgb, var(--x) N%, transparent)`. |
| `darken()` / `color.adjust()` | 10 live calls | Replace with the next token up: `--gt-border-strong`, `--gt-primary-hover`, `--gt-success-text`. |
| Hex literals | 110 lines in 29 files | Token, or a ledger comment if the colour is constant by intent. |
| Other `rgb()` / `rgba()` | 89 lines | Mostly shadows and scrims: use the shadow and scrim tokens. |
| Direct ramp steps | 200 in 52 files (33 in the kit) | `gray-0` as a background (43) → `--gt-surface`; classify the rest by §2.5. |
| Chart colours in TypeScript | 3 files | `PieCharts.tsx`, `ProjectMembershipChart.tsx`, `ContributionsTab.tsx` → the `--gt-chart-*` and `--gt-status-*` tokens, as `var()` strings. |

**The Sass variables.** 107 stylesheets load them through `@use '@styles/index.scss' as *`. Redefining a variable
as a `var()` migrates every use at once, wherever the variable has one meaning:

| Variable | Uses | Redefine as |
|---|---|---|
| `$text-primary`, `$text-secondary`, `$text-tertiary` | 271, 164, 174 | the three text aliases |
| `$border-color` | 188 | `var(--gt-border)` |
| `$background` | 87 | `var(--gt-canvas)` |
| `$primary-hover` | 58 | `var(--gt-primary-hover)` |
| `$error-color`, `$accent-color` | 86, 20 | after their text uses and `rgba()` calls are moved |

Two variables have two meanings and need a pass by property, then by eye:

- `$white` (241): 165 backgrounds → `--gt-surface` (or `-raised` in a menu or dialog); 73 text colours →
  `--gt-on-primary` on a green fill, `--gt-on-fill` on any other.
- `$primary-color` (262): backgrounds and borders → `--gt-primary`; text, `fill` and `stroke` → `--gt-primary-text`.

`$disabled-bg`, `$button-secondary`, `$button-secondary-hover` and `$text-dark` (28 uses together) have no token
yet; map each to the nearest alias and note any light pixel that moves.

## 7. Order of work

Each step is one pull request into `beta`. Steps 1 to 4 must leave light pixel-identical.

1. **Tokens, no visible change.** Add §5.1 and §5.2 with their light values, make §5.4's re-points, change the
   selector of the alias block to `:root, [data-theme="light"]`. Kit: move the labels on fills (`--gt-on-primary` on green, `--gt-on-fill` elsewhere), the tooltip, the
   danger hover, the solid warning badge (it fills with `--gt-warning-text`) and the skeleton to the new tokens.
2. **Lint.** Extend `npm run lint:design` (`scripts/design-adherence.mjs`) to count Sass colour variables, Sass
   colour functions and direct ramp steps outside `components/`, as a ratchet that may only go down.
3. **Sass variables.** §6's redefinitions, then the two by-property passes and the `rgba()` / `darken()` calls.
   Split by feature folder if the diff is too large to review.
4. **Literals, ramp steps, chart colours.**
5. **The dark block and the switch**, shipped off (§8). `[data-theme="dark"]` in `colors.css`, the boot script,
   the Settings control, `color-scheme` per theme.
6. **Design system.** `buildTokens` reads the `[data-theme="dark"]` block and lists two themes; kit cards render in
   both. Ask before publishing to the artifact.
7. **Screen sweep in dark**, feature by feature, then turn it on.

## 8. Switching

- **Boot script.** A few inline lines in `index.html` before the stylesheet: read `localStorage['gt-theme']`
  (`system`, `light`, `dark`; anything else is `system`), resolve `system` with
  `matchMedia('(prefers-color-scheme: dark)')`, set `data-theme` on `<html>`. Inline so there is no light flash.
  Wrap the read in `try`: storage can throw.
- **While open.** A small module (`lib/theme.ts`, name ⚑) owns the mode, listens for the media query changing
  while the mode is `system`, and for the `storage` event so two tabs agree.
- **Settings.** A three-way choice, "Theme: System, Light, Dark", in a new General section of the Settings
  modal (`features/app/pages/Settings.tsx`). `lib/openSettings.ts` lists the sections (`profile`, `email`,
  `calendar`, `apps`); add `general`.
- **`color-scheme`.** `light` in the light block, `dark` in the dark block, replacing the pin in `index.css`. Keep
  that file's comment's lesson: every form control and scrollbar now follows the theme, so a control without its
  own background is correct in both.
- **Public pages.** The landing page (`/`) and `/contact` stay light: `data-theme="light"` on their route
  element, and `<html>` held at light while one of them is mounted (trap 2). Every other route follows the
  setting, signed in or not, so the sign-in page already matches the app the visitor is about to open.
- **Browser chrome.** `index.html` has no `theme-color` meta. Add one per theme (`#EEEEEE`, `#0E1612`) ⚑.
- **Rollout.** Until step 7, the boot script ignores `dark` unless a preview switch is set (a query parameter or
  a second storage key, ⚑), so the theme can be reviewed on beta without students meeting half-dark screens.

## 9. Traps

1. **The landing page reads the app's Sass variables too** (87 uses in `features/landing/`). Once those are
   `var()`s, the landing page is only light because of its `data-theme="light"` wrapper. Land the wrapper in step 1.
   The auth pages (12 stylesheets, 113 Sass variable uses) are themed, and sit on a dark animated gradient
   (`GradientBackGroundWrapper`) in both themes: check their cards against it in dark.
2. **Portals.** Modal, Drawer, Popover, Toast and Tooltip render outside the route element. With the attribute on
   `<html>` they follow the app. On the landing and contact pages they would follow `<html>` too, not the light
   wrapper: those two routes also hold `<html>` at light while mounted, and the boot script does the same for
   their paths before first paint.
3. **`--gt-text-inverse` changes meaning.** Any use left as a label on a fill turns dark-on-green in the dark
   theme. Find them all in step 1 (13 in the kit; 17 `color:` uses in features).
4. **Tests pin values.** `scripts/__tests__/design-tokens.test.mjs` asserts the token build, and
   `lib/__tests__/avatarColors.test.ts` pins the landing's hex copies to `--gt-avatar-1…6`: re-pointing
   `--gt-avatar-4` must keep `#7D3C98`.
5. **`design-adherence.mjs` allows hex in `src/styles/_colors.scss`.** When the variables become `var()`s that
   exemption should go.
6. **recharts takes colours as props.** A `var(--gt-chart-1)` string works for `fill` and `stroke` in SVG; anything
   that parses the colour in script (gradients, opacity maths) does not. Check each chart.
7. **Images.** Nine assets under `src/assets/` plus `public/gt2bulb.svg` were drawn for a light page. Check the
   wordmark, the eye icons and `Arrow.svg` on `#161E1A`; prefer `currentColor` where an icon is one colour.
8. **Class banners** (`lib/classBannerGradients.ts`) are dark in both themes already; on the dark canvas their
   edge disappears. They may need the card ring.
9. **Fourteen inline `style` colours in TSX** will not follow a stylesheet. Appendix B lists the command.
10. **Dark ink on the primary button is a second label colour.** Every `--gt-primary` fill needs
    `--gt-on-primary`, not `--gt-on-fill`: a white label left on the dark theme's green is 3.4:1. A solid success
    badge is different: `--gt-success` stays `green-500` with a white label.
11. **Emails are separate.** They have their own dark rules on `#14291F`; this work does not touch them.

## 10. The maintainer's answers (2026-12-17)

| # | Question | Answer |
|---|---|---|
| 1 | Which green | The proposed ramp (chroma 0.014). |
| 2 | Default for existing users | System. Some will see dark on release day. |
| 3 | Auth and sign-up pages | Themed. |
| 4 | Where the preference lives | Per device. |
| 5 | Where in Settings | A General section. |
| 6 | Retire `--gt-dark-*` and Modal `tone="dark"` | Yes, later. |
| 7 | Primary button on dark | A lighter green fill with dark ink. |

Still the handoff's own (⚑): where General sits among the Settings sections, the theme module's name, the
`theme-color` values, and how dark stays off until the sweep is done.

## 11. Acceptance

- Light: no pixel moves through steps 1 to 4 (screenshots of the kit cards and the main screens, before and after).
- Every pair in `preview.html`'s contrast table passes in the app's dark theme, read from computed styles.
- No Sass colour variable, Sass colour function or raw colour outside `components/` and the ledger.
- System follows an OS change while the app is open; a forced choice survives reload; no flash on load.
- The landing and contact pages are light whatever the setting, including their dialogs; the auth and sign-up
  pages follow it.
- Kit cards exist in both themes in the Design System artifact.

## Appendix A. What was and was not checked

Checked: every count and path above, on `beta` at `2a023cb6`. Every contrast figure, computed with the WCAG 2
formula and again in Chromium from `preview.html`'s computed colours (30 pairs, each green, both themes: no
failures, including the dark-ink primary button). The preview's switch: System follows the emulated OS setting live, forced Light and Dark hold, no
overflow at 390px, no page errors.

Not checked: the app itself in dark (nothing is built), any screen beyond the pieces in the preview, browsers
other than Chromium, the palette under colour-vision deficiency, and how it feels over a long session.

## Appendix B. Commands

Run from `frontend/src`. `F` is the file list every count uses.

```sh
F() { git ls-files '*.scss' '*.css' | grep -v -E '^styles/|^features/landing/'; }
V='\$(primary-color|primary-hover|accent-color|text-primary|text-secondary|text-tertiary|text-dark|background|white|border-color|button-secondary|button-secondary-hover|error-color|error-soft|error-text|success-soft|disabled-bg)\b'
F | wc -l                                                         # 172
F | xargs grep -ohE "$V" | wc -l; F | xargs grep -lE "$V" | wc -l # 1579 in 80
F | xargs grep -ohE "$V" | sort | uniq -c | sort -rn              # per variable
F | xargs grep -nE 'rgba\(\$' | wc -l                             # 79
F | xargs grep -nE '\b(darken|color\.adjust)\(' | grep -vcE ':\s*//'   # 10
F | xargs grep -nE '#[0-9a-fA-F]{3,8}\b' | wc -l                  # 110 (29 files)
F | xargs grep -nE 'rgba?\(' | wc -l                              # 168 (49 files)
F | xargs grep -ohE 'var\(--gt-(gray|green|blue)-[0-9]+\)' | wc -l    # 200 (52 files)
F | xargs grep -hE '^\s*(color|fill|stroke):.*(var\(--gt-primary\)|\$primary-color)' | wc -l   # 103
F | xargs grep -hE '^\s*(color|fill|stroke):.*(var\(--gt-error\)|\$error-color)' | wc -l       # 52
grep -rhoE 'var\(--gt-text-inverse\)' components --include=*.scss | wc -l                      # 13
git ls-files '*.tsx' | grep -v -E '__tests__|landing' | xargs grep -nE "style=\{\{[^}]*(color|background)"  # 14
git ls-files 'features/landing/**/*.scss' | xargs grep -ohE "$V" | wc -l                       # 87
```
