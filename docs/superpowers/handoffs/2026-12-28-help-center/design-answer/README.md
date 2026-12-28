# Help Center: design handoff

Answer to the brief of 2026-12-28 (`uploads/2026-12-28-help-center/`). Built on the kit as it is on beta at `4f9f89e0`.

**Look first at** `ui_kits/grepthink/help-center.html` (the page, with a demo bar for reader, guide, step, theme, width and motion) and `ui_kits/grepthink/help-center-gallery.html` (every state, and all 30 scenes).

## The idea

A help page that is not read. A card says what you will have done. A step is one sentence and one picture, and the picture is grey except for the one thing to press. If you look only at the pictures you can still do the task.

## Decisions

1. **The veil.** A scene keeps its colour only on the marked control. That is the picture and the pointer in one move.
2. **The player is the kit's Drawer**, 560px, full width on a phone. The list stays behind it, and closing it puts you back on your card.
3. **"Take me there" is not in the foot.** It stands under the picture of the place it opens. The foot is Back and Next only.
4. **On the last step they trade places**: "Take me there" turns primary, Next becomes Done and turns outline.
5. **The frame never changes size**, and the sentence holds its lines, so stepping moves nothing but the contents.
6. **Start here is a numbered path**, joined by a short line. Everything else is quieter.
7. **No count of steps on a card.** The player says "2 of 4".

## The page

Body of `/app/help-center`, in the app shell. The header already has the `h1` "Help Center", so the page starts at `h2`.

| Piece | Values |
| --- | --- |
| Column | 1080px at most, centred; 32px between parts, 24px on a phone |
| "What do you want to do?" | `h2`, `--gt-text-h1`/40px, 600; `--gt-text-h2`/32px on a phone |
| Whose guides | kit Badge, `category`: "Student · CSE 115A". No class: "Student" |
| Start here | `h3` 16px/600, then three cards, 20px apart; stacked 12px apart on a phone |
| Everything else | `h3`, then a grid: columns of 248px or more, 12px apart; one column on a phone |
| Contact | hairline above, "Still stuck? **Contact us**", `/contact`, new tab, said to screen readers; 44px high on a phone |
| Loading | 3 + 6 skeleton cards, no headings, no label. "Loading guides" is announced |

**The address.** `/app/help-center/<guide>` opens that guide; the step may be a query. A guide outside the reader's set opens nothing and says nothing.

**Which set.** Decide it above the page and pass one: the role in the selected class; with no class, the account; student while "View class as student" is on.

## Components

### Scene (kit) · `.gt-scene`
`figure` > stage + `figcaption`. Stage: 304px high, 288px below 768px; full width; `--gt-surface-sunken`, 1px `--gt-border`, `--gt-radius-md`, clipped. `inert`, `aria-hidden`, `pointer-events: none`. Caption 8px under, `--gt-text-caption`, `--gt-text-tertiary`; read as "Picture of Assignments". The kit's animations and transitions are off inside it. Below 440px of its own width it swaps to its narrow form (container query).

### Spotlight (kit) · `.gt-spotlight`
- **Veil**: four strips round the control with `backdrop-filter: grayscale(1)`. Four, because Chromium does not cut a backdrop filter with an even-odd `clip-path`. Where the filter is not supported the picture keeps its colour and the ring still marks the control.
- **Ring**: 2.5px `--gt-surface-inverse`, 4px out from the control, the control's own radius + 4. A thin `--gt-text-inverse` line on both sides of it, so it shows on white, on the green sidebar and on a dark card.
- **Tag**: 24px high, 6px radius, 12px/600, the ring's colours. Beside (6px), above or below (4px).
- It measures the control after layout, on resize and when the fonts arrive.

### Guide card (feature) · `.gt-guide-card`
The kit's Card with `onClick`: one button, named by the title. Quiet: `bordered`, 18px icon in `--gt-primary-text`, title 14px/600, outcome 13px/19px. First: 32px number in `--gt-primary`, title `--gt-text-h3`, outcome 14px/21px. Hover and focus are the Card's; pressed is half a pixel down, as the kit's Button. Title and outcome wrap; cards in a row share a height.

### Start here (feature) · `.gt-start-here`
`section` > `h3` + `ol`. The line between cards is 2px `--gt-border-strong`, level with the numbers.

### Player (feature) · `.gt-guide-player`
| Piece | Values |
| --- | --- |
| Position | 24×4px marks, 4px apart, `--gt-primary` up to this step; "2 of 4" 13px |
| "Scrum masters only" | kit Badge with its icon, right of the position |
| Sentence | 22px/30px, 500, control names 700; two lines held. Phone: 19px/26px, three lines held |
| Scene | under the sentence |
| Take me there | 16px under the scene, arrow right; full width on a phone. Announced with the place: "Take me there: Assignments" |
| Foot | Back (outline) left, Next (primary) right. Step 1: Back is not there, and Next does not move |

## Keyboard and screen readers

- A card opens on Enter or Space. Focus goes to the sentence: "Step 1 of 4. Open Assignments and press Start on the TSR that is open."
- Right and Left arrows, Next and Back change the step, and focus goes to the new sentence each time, so each step is announced with its position.
- Tab goes: Take me there, Back, Next, close. Nothing in a scene is reached.
- Esc, the ×, the scrim and Done close it, and focus is back on the card.

## Motion

Tokens only; opacity and a short travel, as in the motion grammar.

| Moment | What happens |
| --- | --- |
| Open, close | the Drawer's own |
| Next, Back | the sentence and the scene's contents fade in and settle `--gt-travel` from the side you are going to, `--gt-dur-base`, `--gt-ease-settle`. The frame stays |
| The spotlight | the colour drains, `--gt-dur-slow` after `--gt-dur-fast`; the ring settles, `--gt-dur-base` after `--gt-dur-base` |
| Reduced motion | the fades stay, the travel goes, the spotlight is simply there |

Nothing loops, apart from the shimmer of the kit's own Skeleton while the page loads.

## Files

- `help-center.css`: one stylesheet, `.gt-*` blocks and `var(--gt-*)` only
- `components/`: `Scene`, `Spotlight`, `GuideCard`, `StartHere`, `GuidePlayer`, `HelpCenter`, each `.jsx` + `.d.ts` + `.prompt.md`
- `scenes/index.jsx`, `scenes/parts.jsx`: the 30 scenes · `SCENES.md`: how to draw more · `scene-check.mjs`: are they still true
- `sample-data.json`: the brief's content, unchanged · `NOTES.md`: answers, kit requests, differences from the app
- `ui_kits/grepthink/`: `help-center.html`, `help-center-gallery.html`, `HelpCenterScreen.jsx` and `help-center-page.css` (scaffolding), `help-center-round.js` (built), `help-center-kit.js`, `kit-snapshot-4f9f89e/`

**Class names to keep**: `gt-scene`, `gt-spotlight`, `gt-guide-card`, `gt-start-here`, `gt-guide-list`, `gt-guide-player`, `gt-help-center`, and `gt-scene-*` for the parts. `data-guide` on a card, `data-spot` on a control.

## Porting

1. Scene and Spotlight go to the kit first, with their stylesheet, before any page.
2. Import from `@components/<Name>/<Name>` where these files say `@gt/kit`.
3. Load the page, its content and its scenes with one lazy import. No library, font or image is added.
4. The two guides that open a dialog (`join-class`, `create-class`) need the sidebar's openers to be callable from the page.
5. Not in this folder's scope: which set a reader gets, and the 15 guides that have no steps yet. **Do not ship a card that opens nothing**: leave a guide out of its set until its steps are written.
