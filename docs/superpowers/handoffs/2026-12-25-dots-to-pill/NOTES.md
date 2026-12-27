# From grid to pill

Open [prototype.html](prototype.html) directly. Scroll down about 100 px, then back through 64 px. For a quick interruption test, alternate between 50 and 90 px. [The screenshots](shots/) show the grid, 160, 310, 440 and 540 ms into the gather, the finished pill, and 300 ms into the return.

## What moves

The header keeps one set of links. Its dark background thins to a strip that keeps white type readable. The dots supply the missing top and bottom edges and fill in behind the links. The last thing to appear is the glass surface with its shadow.

| Time from crossing | Motion |
| --- | --- |
| 0–380 ms | The full-width #0c1f18 bar draws in to a 48 px high strip at 86% opacity on desktop. The logo shrinks from 48 to 38 px and the two ends of the navigation move independently. This keeps the type and buttons undistorted. The timing is the existing marketing morph with `--gt-ease-glide`, cubic-bezier(.4, 0, .2, 1). |
| 0–240 ms | The first dots to leave are near the top centre. Depth adds up to 120 ms of delay and distance from the centre adds up to another 120 ms, squared for a gentle bow. Each allowance is two 60 ms base staggers. |
| 400 ms per dot | Each trip lasts `--gt-dur-slow`. Vertical progress uses smoothstep, 3t² − 2t³. Horizontal progress lags slightly, so the columns lift and then turn inward. Both ends have zero velocity. The last corner dots land by 640 ms. |
| 560–720 ms | Over one `--gt-dur-fast` glide the canvas ink fades, the dark strip yields and the full DOM surface takes over. The overlap lets the shadow develop as the corners close. The clock spans 400 + 320 ms, slow plus steady. |
| Settled | CSS moves the whole header down 3 px and back over 5.6 seconds with ease-in-out and short rests at the ends. Hover and keyboard focus pause it. On exit a one-time 160 ms transform eases out any remaining displacement. |

At 1440 × 900 the canvas has 60 columns and 38 rows, including the partial row at the bottom. Every dot gets a destination. Each column spreads into three lanes on approach, giving 13 tightly spaced horizontal bands. A circle calculation shortens the bands at the rounded ends. The short band sits in the middle, keeping the rim dense. Within the final 68 vertical pixels the dots grow to overlap and darken toward the bar colour. Once the glass reaches full opacity the bitmap clears. The finished surface is 960 × 60 at (240, 12), radius 999 px, rgba(12, 31, 24, .82), blur 12 px and the supplied pill shadow.

**Why trigger it?** The existing threshold already describes the two useful states. With scroll-linked progress a reader could stop with dark dots suspended above the copy. A passive listener changes direction only when `scrollY > 64` changes. One elapsed-time clock runs toward 720 or 0. Reversing changes its destination without rebuilding the grid, taking over scrolling, queuing a second animation or waiting for the first to finish.

I first tried moving sideways early and darkening by elapsed progress alone. It made heavy diagonal stripes over the headline. Delaying the sideways spread and weighting the ink by proximity keeps the motion legible. I also tried a fully opaque strip. It hid most of the packing. The slight translucency lets the dots show through while the white links retain contrast.

## Runtime and access

- The single fixed canvas is transparent, decorative and pointer-inert. Its bitmap tracks device pixel ratio. The 1.4 px radius, rgba(33, 43, 54, .18) ink and 24 px pitch are in CSS pixels. One typed array stores the starts, offsets and delays. At most 21 batched path fills draw a frame.
- Both endpoints release the frame loop. A hidden document, an offscreen canvas or `setVisible(false)` cancels it and settles to the requested state. The CSS float belongs to the fixed header, which stays visible after the hero leaves.
- Below 768 px a repeating CSS radial gradient on the canvas element fades in 160 ms. The bitmap is zero-sized and the header snaps. This avoids a large DPR-scaled bitmap and particle work on phones. The menu breakpoint stays at 700 px.
- Reduced motion snaps both layers, disables the float and removes hover travel. Media query changes apply during a flight. A restored page can start directly at the pill.

## Wiring into React

1. In `Hero.scss` remove the entire `.hero::before` grid, including both masks. Move the near-white base and radial wash to the landing page behind the field. Keep the hero transparent, with its copy and board above the canvas. Avoid an opaque next-section background cutting across the first viewport. Give the hero a minimum height of 100svh.
2. Have the landing parent render one `<canvas ref={fieldRef} aria-hidden="true" />` before the main content, outside any transformed or clipped ancestor. Use the prototype's `#field` and phone styles. Pass a ref to the section in `Hero.tsx` alongside the existing arrival ref. Observe the section with a separate, continuous IntersectionObserver and call `field.setVisible(entry.isIntersecting)`. The once-seen flag cannot signal exit.
3. In `Header.tsx` keep the logo, links, tab, buttons and menu mounted. Add the two presentational layers shown as `.core` and `.glass` in the prototype. Use refs for these, the header, logo and nav. Port the header geometry rules and `measure` / `renderHeader` from the inline script. Reserve the final pill box even at the top. The wide backing extends its rounded ends beyond the viewport. Remove the old modifier transitions and overrides for padding, width, radius, background, shadow and image height when the field is active. Applying both systems would move the target and force layout. Keep the modifier for state and the phone fade.
4. Lazy-import `createDotField` once from a client effect. Measure the untransformed glass box in canvas coordinates once the refs are ready. Supply `{ initial: window.scrollY > 64 ? target : null, onFrame: renderHeader }`. Retain the original header as a fallback until the chunk resolves. Guard the async import against an already unmounted effect.
5. Reuse the threshold in `Header.tsx`. On each boolean change toggle `landing-header--scrolled` and call `field.setTarget(scrolled ? target : null)` in the same update. For a jump straight home, mark the field visible first. Keep the floating class separate and set it only from the settled flag. Use a ref or a dedicated wrapper so React cannot overwrite that class. Never send per-frame progress through React state.
6. On resize, font-driven header size changes or a DPR change, refresh geometry and call `field.resize(target)` even at the top. Re-arm the resolution media query as in `watchDensity`. On unmount disconnect the host observers, remove listeners and call `field.destroy()`. The module handles its own media, visibility and canvas observers. Its compiled ES2020 module is about 2.7 KB gzipped before minification.

The supplied files reference external logo, board, font and configuration assets. The offline page uses an inline SVG mark, system type, a sample Project Atlas board and announcement copy. Account and contact actions open local preview dialogs. The prototype embeds the compiled module, with its export removed for direct file use.

## Measurements

I opened the local file in headless Chrome 160.0.8195.45 on macOS, Apple M3 with ANGLE Metal, at 1440 × 900. Each row is ten alternating scrolls between 0 and 96 px, 870 ms apart, after a 200 ms initial wait. There were 2,280 dots. Times are milliseconds.

| Clock | DPR | Frame intervals | Median / p95 / worst interval | Median / p95 / worst JS callback | Tasks ≥50 ms |
| --- | --- | ---: | --- | --- | ---: |
| Native 60 Hz | 1 | 440 | 16.7 / 16.8 / 16.8 | 1.3 / 2.2 / 3.2 | 0 |
| Native 60 Hz | 2 | 440 | 16.7 / 16.8 / 16.8 | 1.3 / 2.1 / 2.8 | 0 |
| Paced 120 Hz | 1 | 870 | 8.3 / 8.4 / 9.6 | 0.4 / 0.5 / 1.8 | 0 |
| Paced 120 Hz | 2 | 870 | 8.3 / 8.4 / 11.4 | 0.4 / 0.5 / 3.3 | 0 |

I wrapped requestAnimationFrame before page load, took differences between successive timestamps within each flight, timed the callback with performance.now() and collected long tasks with PerformanceObserver. Callback time includes drawing commands and header writes. GPU completion and display presentation are outside that measurement. I captured screenshots separately with stepped timestamps. The DevTools layout count stayed at 2 before and after a gather. The field scheduled no further frames when settled or marked offscreen.

**120 Hz is a simulation.** Chrome's native headless clock ran at 60 Hz. I relaunched with `--disable-frame-rate-limit --run-all-compositor-stages-before-draw` and dispatched the first available frame at or after each 8.33 ms deadline. No complete slots were skipped in those runs, though some intervals exceeded 8.33 ms. The launch flags change the rendering pipeline, so compare timings within each configuration. A physical 120 Hz panel and other laptop GPUs remain unverified. A separate functional check with a fresh macOS home override produced only five callbacks on its first gather. I couldn't reproduce that stall with the standard profile or in a second run with the same override. The table describes the final timed runs.

**Other checks.** TypeScript 5.9.3 passed with strict mode and unchecked indexed access checks enabled. I tested rapid reversals, live resizing, reduced motion, header hit targets, the phone fallback and widths from 320 through 1440 px in Chrome. Headless Firefox 162.0.1 and WebKit 27.2 passed forward and reverse scrolls and phone menu clicks. The system WKWebView also reached both endpoints under stepped timing. Safari itself was not run.
