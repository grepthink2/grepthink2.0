# Brief for Claude Design — the landing page's slug scrollbar (2026-12-25)

**For:** Claude Design, in the GrepThink design project · **From:** the maintainer, through Claude Code ·
**Paste:** `PROMPT.md` in this folder · **Answer goes back to:** Claude Code in `grepthink2/grepthink2.0`

## 1. What the maintainer asked for

In the maintainer's words: a green scroll bar "that moves like a slug", which "when scrolling in either direction
reveals the slug's antlers from a yellow head", and which "expands in length and a little bit of thickness as the
speed of the scroll increases". It should be "dynamic" and have "smooth motion grammar".

The maintainer remembers a drawing like this from an earlier round. What that round produced was different, and
this brief replaces it for the landing page:

- `handoffs/2026-12-22-scrollbar/` drew a thin trail whose gold tip shows only while the bar is held, with no
  animation at all (its decision 6), and a separate rail down the right of the landing page with the whole slug
  travelling along it.
- The rail was built and has now been removed. The maintainer found it broken and did not like it. Nothing on the
  page shows the whole slug any more.

So the slug is now the scrollbar itself: the bar is the body, and the head appears when it moves.

## 2. What is already built, and what it gives you

Claude Code has built the body. Design the head and the motion on top of it; change the body's numbers if the
drawing needs it.

- **Where:** the page at `/` only, in windows at least `768px` wide on a device with a mouse or trackpad. Phones
  and tablets keep the system's scrollbar. The signed-in app is not part of this.
- **What it is:** one fixed element at the right edge, drawn in the DOM, not the browser's scrollbar parts (those
  cannot be animated). The browser's own bar is made invisible on this page while ours is there, and comes back
  in forced colours, in print, and if ours fails to load.
- **How it moves:** its place follows the scroll position exactly, with no lag, because a bar that lags reads as
  broken. What reacts to speed is its shape:

| | At rest | At full speed |
| --- | --- | --- |
| Length | the usual share of the track, at least `48px` | up to `1.6×`, growing away from the direction of travel: the head keeps its place and the tail trails |
| Thickness | `6px` | `10px` |
| Colour | `--gt-primary` (`#018156`) | the same |

- "Full speed" is `3,000px` of scrolling a second. The shape eases back to rest with a critically damped spring,
  in about `400ms`.
- **What the build exposes to your drawing,** on the bar's root element:
  - `--gt-bar-speed`: `0` to `1`, smoothed, the same value that drives length and thickness.
  - `data-direction`: `down` or `up`, the last direction of travel. It stays after the bar comes to rest.
  - `data-held`: present while the reader drags the bar.
  - An empty element at the leading end, `.landing-scrollbar__head`, which is yours to fill. It is at the bottom
    of the bar when the direction is `down` and at the top when it is `up`.
- It can be dragged, and a click on the track pages the document, as a system bar does. Wheel, trackpad and
  keyboard scrolling are the browser's own and are untouched.

## 3. What we need from you

1. **The head.** Yellow, the brand's gold (`--gt-gold`, `#FDC700`), at the leading end of the green body. Say how
   much of the bar it takes, its shape, and how it meets the green (a hard join, the slug's mantle line, a
   gradient).
2. **The antlers.** The maintainer's word for the slug's two eye stalks. They come out of the head as the bar
   moves and go back in at rest. Draw them from the mark the brand already has (`assets/slug.svg` in this
   project: the two stalks with a dot at each tip, in `--gt-ucsc-blue`), small enough for a bar this thin. Say
   how far out they are at each speed, and whether they sway.
3. **Turning round.** The reader reverses direction often and fast. Design what the head does then: does it
   withdraw at one end and come out at the other, travel through the body, or flip? This is the part most likely
   to look wrong, so it needs a drawing of the frames in between and a duration.
4. **The motion, in the product's motion grammar.** Durations and easings come from these tokens; say which one
   each part uses, and where the spring above should be different.

| Token | Value | The grammar uses it for |
| --- | --- | --- |
| `--gt-dur-instant` | `80ms` | a label leaving |
| `--gt-dur-fast` | `160ms` | leaving; a crossfade |
| `--gt-dur-base` | `240ms` | arriving; a glide |
| `--gt-dur-steady` | `320ms` | neighbours gliding to new slots |
| `--gt-dur-slow` | `400ms` | something drawing itself in |
| `--gt-ease-settle` | `cubic-bezier(.2, .8, .2, 1)` | arriving |
| `--gt-ease-leave` | `cubic-bezier(.4, 0, 1, 1)` | leaving |
| `--gt-ease-glide` | `cubic-bezier(.4, 0, .2, 1)` | a glide |

5. **The states.** At rest (is there a head at all, or only the green body?), moving slowly, moving fast, the
   pointer over the bar, held and dragged, at the top of the page, at the bottom of the page (does the head press
   against the end?), and idle for a while (does the bar fade, as a system overlay bar does?).
6. **The track.** Whether one shows, and when.
7. **The grounds it crosses.** The page is light, with one dark band (`#0c1f18`) and a dark footer. The bar passes
   over both. Give its colours on each, with contrast of at least 3:1 for the body against its ground.
8. **Reduced motion.** No stretch and no travel of the antlers. Say what is left: a plain green bar, or a bar with
   a still head.

## 4. Limits

- Colours are `--gt-*` tokens. No new colour. The brand book reserves gold for "achievements, stars and 'team
  set'"; this adds one use, so say so in your answer for the brand book.
- What changes every frame can only be `transform` and `opacity`, on the bar and its children. No filter, no
  layout property, no SVG path morphing per frame.
- The head and antlers are inline SVG or plain elements, drawn with tokens. No image is fetched.
- No animation library. Nothing on the page may move while the reader is not scrolling, apart from the bar
  settling back to rest.
- The bar is decoration for a mouse user: it is hidden from assistive technology, and takes no keyboard focus.
- At most `14px` wide including the head and antlers, so it stays in the page's edge and clear of the content.

## 5. What to send back

1. **A preview page:** one self-contained HTML file with a tall page to scroll, the bar working on it with your
   head and antlers, a slider that sets the speed by hand, a switch for direction, a switch for reduced motion,
   and a section of the page in the dark band's colour.
2. **A frame sheet:** the bar drawn at rest, slow, fast and turning round, in both directions, on light and dark.
3. **The head and antlers as SVG,** with their paths, in a `14px` wide box, coloured by tokens.
4. **A table of values:** every size, colour, duration and easing, by state.
5. **Your answers to §3,** and anything in §2 you changed and why.
6. **What you are unsure of.**

## 6. What was checked, and what was not

The body in §2 was run in Chromium on macOS, driven by script: with bars drawn over the content, and with classic
15px bars (the browser's own bar goes invisible, nothing shifts sideways, and it comes back when the window
narrows). Stretch, turning round, dragging, a click on the track, print and forced colours were all tried there.

Not tried: Safari, Firefox, Windows or Linux, a hand on a real trackpad, and a real mouse wheel, where scroll speed
arrives in steps and not smoothly. If the head needs a floor under the speed to look right on a wheel, say so.

Two facts about the body that bear on the drawing:

- The green is one colour on every ground. Its contrast is 4.9:1 on the page, 3.5:1 on the header and footer
  (`#0c1f18`) and 3.1:1 on the dark band, which passes with little to spare.
- Where the system draws classic bars, the page cannot paint inside the strip the browser's bar kept. Our bar
  stands just left of that strip, which stays the page's colour.
