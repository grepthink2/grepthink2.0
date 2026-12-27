# Prompt: review the landing page's scrolling across browsers

You are reviewing how one web page behaves while it scrolls, in three browser engines. You are not fixing
anything: the result is a report. Read `README.md` beside this file first; it says what each part must do.

## Set up

1. Clone `grepthink2/grepthink2.0` and check out `feat/landing-polish`. Read `AGENTS.md` at the root.
2. In `frontend/`: `npm ci`, then start the page with no backend:
   `VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_ANON_KEY=preview npx vite --port 5197 --strictPort`.
   The landing page is `http://localhost:5197/` and needs no sign-in. Do not use any other environment.
3. Install Playwright with all three engines in a folder outside the repository
   (`npx playwright install --with-deps chromium firefox webkit`). Add nothing to the repository's dependencies.

## Rules

- Change no file in the repository, open no pull request and push nothing.
- Touch no deployed site and no database. The page under test is the local one only.
- Run each check headed where the box allows it (under `xvfb-run` if it has no display): a hidden page throttles
  animation frames and gives wrong timings.
- A check you could not run is reported as not run, with the reason. Never fill a cell from what the code suggests.

## The matrix

Run every check below in Chromium, Firefox and WebKit, at 1440 × 900 unless it names a size. Where you have real
Safari on macOS, run them there as well and report it as its own column.

**A. The browser's own scrollbar**
1. After the page settles, `document.documentElement` has the class `landing-own-scrollbar`, and
   `.landing-scrollbar` exists. Take a screenshot of the right 40px of the window while scrolling: is any bar
   drawn other than the green one?
2. Repeat with classic scrollbars forced on (Chromium: `--disable-features=OverlayScrollbar`; Firefox:
   `ui.useOverlayScrollbars = 0`; WebKit: whatever the build offers, else not run). Is the browser's bar
   invisible, is its room kept (`--gt-bar-room` on `<html>` is its width), and does the page's width stay the
   same from before the class to after?
3. Open "What's new" from the header. Does the dialog's own scroller still show a scrollbar?
4. Does `window.scrollY` stay the same across the moment the class is added? (Scroll to 2,600px, reload, and
   compare just before and just after `.landing-scrollbar` appears.)

**B. Our scrollbar and its slug**
1. Wheel down at about 60, 300 and 3,000px a second, then up. At each: the bar's top equals
   `scrollY / (scrollHeight − innerHeight) × (innerHeight − its resting length)` within 1px; `--gt-bar-speed`
   rises with speed and returns to 0 within about 500ms of stopping.
2. Screenshots at 4× device scale of the bar's leading end at each speed, on the white page, on the dark course
   band and on the footer: is the gold head out, are both stalks drawn, is nothing gold at rest?
3. A turn at speed: sample every frame for 500ms after reversing. Is there any frame with both heads visible?
   Does the change ease, or snap?
4. Hover the bar at rest: does the head peek out? Press and drag it 200px: does the page scroll by the matching
   amount, and does text on the page stay unselected? Press the strip below the bar: does the page go down a page?

**C. The dots and the pill**
1. At scroll shares 0, 0.25, 0.5, 0.75, 1 and back (the gather is done at `min(480, max(240, innerHeight × 0.45))`
   px): read `--gt-pill-rest`, `--gt-pill-bar`, `--gt-pill-fill` from the header and `--gt-ground-shade` from
   `.landing__ground`. `--gt-ground-shade` should be 1 minus the share. Screenshot the top 200px at each.
2. Jump from the top to 1,200px with `scrollTo`: does the gather play over about 720ms and end with the header
   holding `data-floating`?
3. Frame times while wheeling slowly through the gather: the longest frame, and how many are over 20ms.

**D. The hold, the pinned stage and the sheet of dots**
1. Scroll through the hero's hold: does the hero stay put for one extra screen, and do the cards swap at the half
   both ways with neither card visibly passing through the other?
2. Scroll through Observe, Account and Build: does the stage stay under the header, and does its scene match the
   text beside it? Screenshot each.
3. While the stage is still moving with the page (before it pins), take two screenshots 11px of scroll apart and
   compare the dots inside the stage: they should be at the same screen positions in both.
4. Are any dots drawn outside a stage or outside the dark band? Screenshot the whole page top to bottom in
   viewport-sized steps and look for dots where there is no stage. This is the failure that matters most.
5. While pinned: does the stage's `.spotlight__sheet::before` have a running animation named
   `trio-sheet-drift`? If the engine has no scroll timelines, are the dots simply still?
6. The dark band ("Everything else a project course needs"): is there any hard line at its top or bottom edge,
   at 1440, at 1441 and at 1280 wide? Do its dots stay still on screen as it scrolls?

**E. Narrow and reduced**
1. At 390 × 844 with a touch device emulated: no `.landing-scrollbar`, no canvas with class `landing-dots`, no
   pinned stage, and no sideways scroll (`scrollWidth === innerWidth`).
2. With `prefers-reduced-motion: reduce` at 1440 × 900: the bar keeps its resting shape, nothing gold appears
   while scrolling, no card floats, and every dot is on its own box (`position: absolute` on the sheets).

## The report

Write one Markdown file and attach the screenshots it cites. Its shape:

1. **A table:** one row for each check above (A1 to E2), one column for each browser, each cell one of
   `pass`, `fail`, `differs` or `not run`, with a footnote number where it is not `pass`.
2. **Findings**, worst first. For each: the browser and version, the check, what happened, what was expected,
   the screenshot or the numbers, and the file and rule you believe is responsible. Say how sure you are, and
   whether you reproduced it more than once.
3. **Not covered:** what a box without macOS could not answer, named item by item.

Keep it to what you observed. Suggest a fix only where you tried it in the browser's developer tools and saw it
work, and say that you did.
