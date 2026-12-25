# Brief: the hero's dots gather into the floating pill header

You are designing and prototyping one animation for a marketing landing page (React 19, TypeScript, Vite, SCSS;
no animation library and none may be added). Work only inside this folder. Do not touch anything outside it.

## What exists (read `context/`)

- `context/Hero.scss`: the hero has a halftone dot grid as its background (`.hero::before`: 1.4px dots of
  `rgba(33, 43, 54, 0.18)` on a 24px grid, on a near-white page). Today a radial mask fades the dots out behind
  the headline, and the grid stops with a hard edge where the hero ends.
- `context/Header.scss` + `Header.tsx`: a fixed header. At the top of the page it is a full-width dark bar
  (`#0c1f18`). Once the reader scrolls, the class `landing-header--scrolled` turns it into a centred floating
  pill: max-width 960px, radius 999px, `rgba(12, 31, 24, 0.82)`, blur 12px, shadow, 12px from the top. The morph
  today is CSS transitions, 0.38s.
- `context/motion-tokens.txt`: the product's motion durations and easings (the "motion grammar").

## What the maintainer asked for

1. The dot background should be uniform and fill the whole first screen (no fade hole behind the headline, no
   hard break at the hero's bottom edge). Treat it as one fixed, viewport-sized field behind the hero.
2. When the reader scrolls and the header becomes the pill, the dots animate out: **all the dots bunch up and
   form the floating pill header.** Something modern, with a high frame rate and very smooth motion. Scrolling
   back to the top plays it the other way (the pill gives the dots back).
3. Once formed, the pill has a slight, slow floating motion (a few pixels, like a card hovering).

You choose the motion design. Make it feel deliberate and physical, not like a particle demo: think about how
the dots leave (order, stagger by distance or by column, curved paths, speed), how they pack into the pill's
shape (density, merge into a solid surface), and the hand-off from "dots drawn on a canvas" to "the real DOM
pill with its text and buttons". The dark bar that the header is at the top of the page is part of the problem:
decide what it does while the dots gather (for example it could thin out, or the pill could be born from the
dots while the bar dissolves) and say why.

## Hard requirements

- 60fps on a mid laptop at 1440x900 and no dropped frames on a 120Hz display; around 2,000 dots on desktop.
  Measure it (frame times, long tasks) and report the numbers.
- Device pixel ratio aware, crisp dots. No layout work per frame; transform/opacity or one canvas only.
- Interruptible and reversible at any moment: the reader may reverse direction mid-flight, or flick up and down.
  Decide between scroll-linked (progress follows the scroll position with smoothing) and triggered (plays in a
  fixed time once a threshold is crossed), and justify the choice. Either way it must never fight the scroll.
- Runs nothing when idle: no animation frame loop while nothing moves, and none while the tab is hidden or the
  field is off screen. The float of the pill is CSS only.
- `prefers-reduced-motion: reduce`: no travel. The dots fade and the pill appears, or simply snaps as today.
- Phones (below 768px): cheaper. Fewer dots or a pure CSS fallback. Say which and why.
- No dependencies. The production code will be loaded as its own lazy chunk, so keep it small and self-contained.
- Works in current Chromium, Safari and Firefox. Do not use CSS scroll timelines.
- The header's text and buttons must stay real DOM, readable and clickable throughout.

## Deliver, in this folder

1. `prototype.html`: one self-contained page (inline CSS and JS, no network) that reproduces the hero (headline,
   two buttons, a white card on the right), the header bar and pill with the same sizes and colours as the
   context files, enough page below to scroll, and the full animation. It must run by opening the file.
2. `dotField.ts`: the production module, framework-free TypeScript, strict-mode clean, with a small API such as
   `createDotField(canvas, options): { setTarget(rect | null), resize(), destroy() }` (shape it as you see fit),
   documented in comments. No DOM queries of its own beyond the canvas it is given.
3. `NOTES.md`: the motion design in plain words (what moves, in what order, how long, which easings, how it maps
   to the motion tokens), the scroll-linked versus triggered decision, the hand-off between canvas and DOM, the
   measured performance and how you measured it, the reduced-motion and phone behaviour, how to wire it into
   `Hero.tsx` and `Header.tsx` (which class or event to hook, what to remove from `Hero.scss`), and anything
   you tried and rejected.

Check your work by actually loading `prototype.html` in a headless browser if one is available on this machine,
scrolling it by script, and capturing a few screenshots mid-flight into `shots/`. Fix what looks wrong before you
finish.
