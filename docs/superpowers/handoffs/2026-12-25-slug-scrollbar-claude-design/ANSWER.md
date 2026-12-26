# Answer — the landing page's slug scrollbar: head, eye stalks and motion (2026-12-25)

**For:** Claude Code in `grepthink2/grepthink2.0` · **From:** the GrepThink design project ·
**Answers:** `handoffs/2026-12-25-slug-scrollbar-claude-design/README.md` (its § numbers are used below) ·
**Checked in:** Chromium only, by script (§ "What was checked").

## What is in this folder

Claude Design's answer came as seven files. Two are kept here: this one, and `slug-head.svg`, the head and stalks
as a drawing in a 14 × 24 box. The rest were a working preview page, a sheet of every state drawn at 4×, the
stylesheet and the markup. The stylesheet and the markup are now in `frontend/src/features/landing/components/`
(`ScrollBar.scss`, `ScrollBar.tsx`), so read the design's values there or in the tables below.

## The idea in one paragraph

The body's round end is the slug's mantle. The head lives under it: a gold capsule that slides out ahead of the bar
as soon as the bar moves, with the two eye stalks unfolding from its tip, and slides back under when the bar comes
to rest. Nothing is attached to the bar: the head is drawn beneath the green, scales with the body's thickness, and
is let out by the same number that stretches the body. At rest the bar is plain green.

## The body (§2): nothing changed

The design uses only what the build exposes: `--gt-bar-y`, `--gt-bar-length`, `--gt-bar-thick`, `--gt-bar-speed`,
`data-direction`, `data-held` and the empty `.landing-scrollbar__head`. No change to `ScrollBar.tsx`, `barShape.ts`
or the spring.

- **One addition to the head's own rule:** `z-index: -1`, so the head paints under the body and both end caps.
- **Optional, off in the preview by default:** a floor under the pull for a stepped wheel. See "Unsure" 1.

## Answers to §3

### 1. The head

- **Colour:** `--gt-gold`, with a 1px inner outline in `--gt-ucsc-blue`, as the mark is drawn.
- **Shape:** a capsule, eight tenths of the body's width at every speed (4.8px on a 6px bar, 8px on a 10px bar).
- **How much of the bar:** none of its length. The head is ahead of the bar's leading end, not inside it, so the
  bar's ends stay the true scroll position. Fully out, 9px of it shows at full size (7.2px on a thin bar).
- **How it meets the green:** the slug's mantle line. The green end cap overlaps the gold with its own round edge.
  No gradient, no hard straight join.
- **As it comes out** it swells from 0.7 of its width to full, and fades in over the first sixth of its travel, so
  nothing gold shows at rest.

### 2. The antlers

- **Drawing:** two stems from points 2.4px behind the head's tip and 1.4px either side of its middle, each with an
  eye at its tip. A stem is the mark's blue line (1px, `--gt-ucsc-blue`) with a 0.6px gold edge; an eye is a 3px gold
  disc with a 1.7px blue dot. The gold edge is what shows on the dark grounds, the blue line on the light ones.
- **How far out, by speed:**

| `--gt-bar-speed` | Scrolling at | Head | Stalks | Lean |
| --- | --- | --- | --- | --- |
| 0 | rest | in, not drawn | in | |
| 0.02 | 60px/s | 40% out | starting | 26° |
| 0.05 | 150px/s | fully out | 38% | 25° |
| 0.10 | 300px/s | out | fully out, 5px | 25° |
| 0.30 | 900px/s | out | 5.4px | 22° |
| 1.00 | 3,000px/s | out | 6.25px | 12° (swept back) |

- **Sway:** yes, ±5°, the two stalks out of step. It is driven by the bar's place (`sin(0.3 × --gt-bar-y)`, one
  swing for every 21px the bar travels), not by a clock, so it stops the instant the reader does.
- **Width:** the widest the whole drawing gets is 10.2px (measured over a scripted run), inside the 14px strip.
- **Reach:** the head and stalks need up to 15px ahead of the bar's end.

### 3. Turning round

Each end of the bar has its own slug, and `data-direction` says which one may be out. On a turn:

1. **0ms:** the reader reverses; the build flips `data-direction`.
2. **0 to 160ms:** the head that was leading goes in (`--gt-dur-fast`, `--gt-ease-leave`). Meanwhile the built
   spring carries the body back through rest: it crosses zero about 100ms after a symmetric turn.
3. **160 to 400ms:** the head at the other end comes out (`--gt-dur-base`, `--gt-ease-settle`, after a delay of
   `--gt-dur-fast`), as the tail starts to trail the new way.

So it withdraws at one end and comes out at the other: 400ms in all (`--gt-dur-slow`), leaving faster than
arriving, as the grammar has it. It does not flip or travel through the body. In a scripted turn at full speed, no
frame showed both heads. `frames.html` draws nine frames of it, at full speed and at cruising speed, both ways.

### 4. The motion

| Part | Driven by | Duration and easing |
| --- | --- | --- |
| Body length and thickness | the build's spring | 400ms critically damped, as built. No change asked |
| Head and stalks coming out and going in with speed | `--gt-bar-speed` | the same spring: they are functions of its value, with no transition of their own |
| The end that stops leading (a turn) | `data-direction` | `--gt-dur-fast`, `--gt-ease-leave` |
| The end that starts leading (a turn) | `data-direction` | `--gt-dur-base`, `--gt-ease-settle`, delay `--gt-dur-fast` |
| Head out under the pointer or a drag | `:hover`, `data-held` | in: `--gt-dur-base`, `--gt-ease-settle`; out: `--gt-dur-fast`, `--gt-ease-leave` |
| The track | `:hover`, `data-held` | opacity, `--gt-dur-fast`, linear, both ways |
| Sway | `--gt-bar-y` | none: a function of position |

`--gt-dur-instant`, `--gt-dur-steady` and `--gt-ease-glide` are not used. Per frame, only `transform` and `opacity`
change. The two transitions on a turn and under the pointer run on registered custom properties
(`--gt-slug-gate`, `--gt-slug-floor`), which feed those transforms.

### 5. The states

| State | Body | Head | Stalks | Track |
| --- | --- | --- | --- | --- |
| At rest | 6px, plain green | none | none | none |
| Moving slowly (0.08) | 6.3px | out | 75% out, leaning 25° | none |
| Moving fast (1.0) | 10px, 1.6× long | out | 6.25px, swept back to 12° | none |
| Pointer in the strip | as it is | as it is | as it is | shows |
| Pointer on the bar, at rest | 6px | 45% out | nubs (32%) | shows |
| Held, not moving | 6px | fully out | 70% out | shows |
| Held and dragged | by speed | out | by speed, at least 70% | shows |
| Top or bottom of the page | flush with the track's end | runs off the window's edge over the last 15px | with it | |
| Idle for a while | does not fade | | | |

- **The ends:** the head does not press against the end. The bar meets the track's end exactly, as a system bar
  does, and the head, being ahead of it, leaves the window. It is in again within 400ms of stopping anyway.
- **Idle:** no fade. The browser's bar is hidden on this page, so this is the only sign of where the reader is, and
  a fade would be something moving while the reader is still.

### 6. The track

None at rest or while scrolling. With the pointer in the 14px strip, or the bar held: a 6px rounded line the
height of the window less 4px at each end, `--gt-primary` at 16% opacity. It tells the reader the strip can be
pressed.

### 7. The grounds

No ground is detected: every part is drawn so that it holds on all of them.

| Part | On white | On `#0c1f18` | On `#0f2a20` |
| --- | --- | --- | --- |
| Body, `--gt-primary` (as built) | 4.9:1 | 3.5:1 | 3.1:1 |
| Head fill, `--gt-gold` | 1.6:1 | 10.9:1 | 9.7:1 |
| Head outline and stem line, `--gt-ucsc-blue` | 11.3:1 | 1.5:1 | 1.4:1 |

On light grounds the blue outline carries the head; on dark ones the gold does. Blue on gold is 7.2:1 (the eye's
dot); gold against the green it comes out of is 3.1:1.

### 8. Reduced motion

A plain green bar while scrolling: the build already keeps the shape at rest, so the speed is 0 and nothing comes
out. No travel, no sway, no turn. Under the pointer or a drag, a still head fades in at the leading end
(opacity, `--gt-dur-fast`, linear) and out again.

## Every value

| What | Value |
| --- | --- |
| Head | 8 × 15px capsule at full size, radius 4px; `--gt-gold`; inset outline 1px `--gt-ucsc-blue` |
| Head width | `--gt-bar-thick` × 0.8 × (0.7 + 0.3 × out) |
| Head travel | 10.5px × size, from 1.5px inside the green to 9px ahead of it |
| Head opacity | 0 to 1 over the first sixth of its travel |
| Size | `max(0.8, --gt-bar-thick / 10)`: the stalks and the travel never draw under 0.8 of full size |
| Head out | `clamp(0, speed × 20, 1)`: full by 0.05 |
| Stalks out | `clamp(0, (speed − 0.02) × 12.5, 1)`: 0.02 to 0.10 |
| Stem | 1 × 5px, radius 0.5px, `--gt-ucsc-blue`, edge 0.6px `--gt-gold`; length × (1 + 0.25 × speed) |
| Eye | 3px disc `--gt-gold`, dot 1.7px `--gt-ucsc-blue`; it grows in over the first half of the stalk's travel |
| Stalk base | 2.4px behind the head's tip, ±1.4px from its middle |
| Lean | 26° − 14° × speed, each side |
| Sway | ± 5° × stalks out × `--gt-motion`; `sin(0.3 × --gt-bar-y)`, the right stalk 1.3 radians ahead |
| Pointer on the bar | floor 0.45: head 45% out, stalks 32% |
| Held | floor 1: head out, stalks at least 70% |
| Track | 6px wide, radius 3px, inset 4px top and bottom, `--gt-primary`, opacity 0.16 |
| Leading-end gate | 1 at the end `data-direction` names, 0 at the other |

## To build it

1. Put `head-markup.html` inside `.landing-scrollbar__head` (in `ScrollBar.tsx`: two `landing-slug-end` spans).
2. Add `slug.css` to `ScrollBar.scss`. It needs `--gt-motion`, the three duration and two easing tokens named
   above, `--gt-primary`, `--gt-gold` and `--gt-ucsc-blue`, all of which exist.
3. Nothing in the frame loop changes.

Class names: `landing-slug-end` (`--top`, `--bottom`), `landing-slug`, `landing-slug__lead`, `landing-slug__head`,
`landing-slug__stalk` (`--r`), `landing-slug__stem`, `landing-slug__eye`.

## For the brand book

Gold's reserve grows by one use. Suggested wording: "Gold is for achievements, stars, 'team set', and the banana
slug: its mark, and its head on the landing page's scrollbar." This design also replaces two decisions of the
2026-12-22 scrollbar handoff for the landing page: its 6 (nothing is animated) and its 7 (gold only while held).

## Unsure

1. **A real wheel.** Only scripted notches were tried: eight jumps of 100px, 110ms apart. As built, the speed stays
   between 0.08 and 0.18 through them, so the head stays out and the stalks dip to about 78% between notches. One
   notch alone raises the speed to 0.10 and shows the head for about 200ms. That looked right, so no floor is asked
   for. If a real wheel looks twitchy, the fix is in `turn()`: while scrolling goes on, and for 120ms after the last
   movement, keep the pull's size at 0.12 or more. The preview's "Wheel floor" switch does exactly that.
2. **It is small.** At 1× the head is 5 to 8px wide and a stem is a 1px line. On a low-density display the stalks
   may read as two specks. The last row of the frame sheet is at actual size: judge it there, on your own screen.
3. **Gold on white is 1.6:1.** The head relies on its blue outline on light grounds. If it looks thin, the outline
   could go to 1.5px.
4. **Plain green at rest.** I chose no head at rest so that the turn has nothing to hide. If the bar should always
   show it is a slug, a 1px gold sliver at the last-leading end is possible, at the cost of a visible swap on a turn.
5. **The ends of the page.** Running off the edge needs nothing from the build. Tucking the head back under the
   mantle as the room runs out would be more alive, and needs the room ahead as a number from the frame loop.
6. **For up to 60ms of a turn the old head is on what has become the tail.** The spring crosses zero at about
   100ms and that head is not fully in until 160ms. It is 37% out at 120ms. I could not see it at speed.
7. **Sway depends on the page's length.** One swing per 21px of the bar's travel is about 120px of scrolling on
   this preview in an 800px window. On a much longer page it slows down; on a short one it quickens.
8. **Browsers.** Transitions on registered properties need Chromium 85, Safari 16.4 or Firefox 128; without them
   the turn and the pointer's peek still happen, without easing. `sin()` in a transform needs Chromium 111, Safari
   15.4 or Firefox 108; without it there is no sway. Neither fallback was run.
9. **A drag back and forth** turns the slug round each time, 400ms a turn. It may feel busy while held.

## What was checked

In Chromium, by script, on `preview.html` (a hand port of `ScrollBar.tsx` and `barShape.ts` with the same numbers):

- A turn at full speed: the leading end's gate went 1 → 0 in 160ms and the other's 0 → 1 between 160 and 400ms;
  no frame showed both heads.
- The drawing's width over that run: 10.2px, inside the 14px strip.
- At rest: no running animation, and the head not drawn.
- The pointer on the bar, a press, a drag (the page scrolled) and letting go: the head held out and released.
- The bottom of the page: the bar's end at the window's edge, the head beyond it.
- Reduced motion: speed stayed 0 through a scroll and nothing was drawn.
- No script errors.

Not checked: Safari, Firefox, Windows, a real wheel or trackpad, a low-density display, the code in the real
landing page, and forced colours and print beyond the rule that hides the slug with the bar.
