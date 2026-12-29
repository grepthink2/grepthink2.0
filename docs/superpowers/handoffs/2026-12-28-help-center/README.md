# Brief for Claude Design — the Help Center: guides, and the pieces that draw them, 2026-12-28

**From:** the grepthink2.0 codebase (beta at `4f9f89e0`) · **To:** the "GrepThink Design System" Claude Design project
**Companion spec:** none yet. The maintainer and the codebase are still designing this feature; your answer feeds
the spec. So this brief separates what the maintainer has decided (§2) from what is only proposed (marked ⚑, and
open to argument in `NOTES.md`).
**Sample data:** `sample-data.json` in this folder.
**Builds on:** the kit as published (Card, Button, Drawer, Stepper, Tag, Badge, EmptyState, Skeleton, Slider, Table,
Modal and the rest), the brand book's Content, Visual Foundations and Motion sections, and both themes.
**Answer with:** `design_handoff_help_center/README.md` and `NOTES.md`, plus the components in §11. The codebase
builds the page from that handoff. Nothing is built yet.

## 1. What we are asking for

The sidebar's last item, **Help Center**, has never had a page: today it opens the public contact form in a new tab.
It becomes a real page inside the app, at `/app/help-center`, where a person new to GrepThink learns how to do the
things their role does. Each thing is a **guide**: a few short steps, each step one sentence and one picture, with
a button that opens the real page.

The pictures are the heart of this round. They are not screenshots. A screenshot goes stale with every change to
the UI, needs a light and a dark copy, and cannot be read by anyone at phone width. Instead each step shows a
**scene**: a small, framed, inert piece of the real interface, built from the kit's own components with invented
data, with the one control the step talks about marked. Because a scene is made of the kit, it follows the theme and
restyles when the kit does.

This round designs the **custom pieces** the page needs, none of which the kit has:

- **The Scene** (§5.1): the frame that holds a miniature of the interface and makes it read as a picture, not as
  something to press.
- **The Spotlight** (§5.2): the mark on the one control a step is about.
- **The scene set** (§5.3): the scenes for the nine guides in `sample-data.json`, and the rules for drawing more.
- **The guide card** and the **Start here row** (§5.4, §5.5): how the page lists what you can learn.
- **The guide player** (§5.6): an opened guide, one step at a time.
- **The page** (§5.7) that holds them, for a student, a TA and an instructor, with its footer link to Contact.

Not in scope: the guides' wording beyond the samples (the codebase writes each guide against the real page), a
search, a tour that follows the reader onto the real pages, video, progress tracking, the public site, and the
contact form itself.

## 2. Decisions already made (binding)

From the maintainer, 2026-12-28:

1. **Help Center is a page in the app,** behind sign-in, in the app shell. It no longer sends anyone to Contact.
2. **A reader sees only the guides of their own role.** A student sees student guides, a TA sees TA guides, an
   instructor sees instructor guides. There is **no switch, no tabs and no filter** between roles, and nothing on
   the page says that other sets exist.
3. **A guide is text steps with links into the app,** not a video and not a tour that runs on the real pages.
4. **Each step has a dummy component in place of a screenshot:** the scene of §1.
5. **A link to Contact stays on the page** ("Still stuck? Contact us").
6. **It must feel very modern and very simple.** The reader is a UC Santa Cruz undergraduate, a TA or an instructor
   who is in a hurry, half paying attention, and will not read a paragraph. Design for the reader who looks at the
   picture first and the sentence second. If a step needs concentration to follow, the step is wrong.
7. **The page's code loads only when the page is opened.** The app's first download does not grow, so nothing here
   may depend on a new library, a font or an image file.

Facts from the codebase that the design must fit:

8. **Roles belong to a class, not to an account.** One person can be a TA in one class and a student in another. The
   page follows the reader's role in the **selected class** (the class named in the sidebar's class selector). With
   no class selected it follows the account: an account that can create classes gets the instructor guides, any
   other the student guides. While an instructor uses "View class as student", they get the student guides.
9. **Some guides are the same for every role** (Messages, the calendar link). They appear in each set as that set's
   own; the reader never learns they are shared.
10. **A guide's button can open a page or a dialog.** Join Class and Create Class are dialogs opened from the
    sidebar and have no address; Settings sections have one (`/app/settings/calendar`).

## 3. Rules for the round

- **The kit only, for everything real.** The page's own buttons, cards, drawer, tags and empty states are the
  kit's, as published. No kit block re-declared in feature CSS and no hand-built button. Anything new is named in
  `NOTES.md` as a kit addition or a feature component (§8).
- **Scenes are built from the kit too.** A scene shows a real Button, a real Slider, a real Table row from the
  bundle, laid out as the real page lays them out, not a drawing of one. Where the real page uses markup of its own
  that the kit lacks (the eight boxes of the class code, the TSR form's own step buttons), draw the nearest kit
  piece and say so in `NOTES.md`.
- **Invented data only** in scenes: the names, class and team in `sample-data.json`. No real person, no real class
  code, `example.edu` for any email.
- **The brand book holds.** Flat and calm: no gradients, no glass, no stock illustration, no emoji. The banana slug
  is the only mascot and gold is its colour. "Modern" here comes from space, type, a clear order and motion that
  follows the Motion section, not from decoration. If you believe the page needs one thing the brand book forbids,
  argue it in `NOTES.md` and draw both.
- **Words.** Second person, a verb first, the control named exactly as the screen names it and set in bold:
  "Press **Start** on the TSR that is open." A step is one sentence of at most 14 words. A guide's title is the task
  as the reader would ask it, at most four words: "Submit a TSR", never "Assignments". Use the app's vocabulary:
  TSR, **Went well**, **To improve**, Contribution, TA meeting, Product Owner, Meeting TA, Review TA. A deadline
  reopened by staff is "Accept late submissions", never an "extension".
- **State is never colour alone.** WCAG 2.1 AA, every action by keyboard, touch targets of at least 44px on phones.
- **Light and dark.** Tokens only (`var(--gt-*)`), no raw hex. Every state in both themes.
- **Motion** from the Motion section's tokens and rules. Reduced motion keeps the fades and drops the travel. Nothing
  loops for ever, and nothing makes the reader wait before they can press Next.

## 4. Who sees what

| Reader | Sees | Start here (⚑ proposed) |
| --- | --- | --- |
| Student in the selected class | the student guides | Join your class · Find a team · Submit a TSR |
| TA in the selected class | the TA guides | Set your meeting · Take attendance · Review a team's TSRs |
| Instructor of the selected class | the instructor guides | Create a class · Bring in your roster · Create a TSR |
| No class selected, student account | the student guides | the same as a student |
| No class selected, account that can create classes | the instructor guides | the same as an instructor |
| Instructor in "View class as student" | the student guides | the same as a student |

The page header says whose guides these are and for which class ("Student · CSE 115A"), as plain text or a Tag. It
is a label, not a control.

## 5. The pieces

Names are placeholders: name the components as you see fit.

### 5.1 The Scene

A frame around a miniature of one piece of the interface: a stretch of the sidebar, three rows of a table, a
dialog's form, one card. What it must do:

- **Read as a picture at a glance.** Nobody should try to press what is inside it, and nobody should mistake it for a
  live part of the page. How (a tinted stage, a scale, a caption strip, a cropped edge that says "this continues")
  is the main question of this round.
- **Be inert.** Nothing inside takes focus, the pointer or a screen reader's attention. The step's sentence already
  says what the scene shows, so the scene is decorative for assistive technology. Say in `NOTES.md` if you think a
  scene needs a text alternative of its own.
- **Show a part, not a page.** A scene is the smallest piece of the screen that lets the reader recognise the place
  when they get there: usually one region and its neighbours faded or cropped. Never a whole page shrunk until its
  text cannot be read: text inside a scene stays legible (say what the smallest size is).
- **Hold its box.** Every scene in a guide has the same outer size, so the player does not jump between steps. Give
  the size at desktop and at phone width, and say how a wide scene (a table) fits a 320px screen.
- **Follow the theme** by itself, since its contents are the kit.
- **Say where it is.** ⚑ A small label names the page the scene comes from ("Assignments", "Home · Schedule"), so
  the reader connects the picture to the sidebar item.

### 5.2 The Spotlight

The mark on the one control a step is about: the button to press, the field to fill, the row to open.

- **One per scene.** If a step seems to need two, it is two steps.
- **Never colour alone,** and visible in both themes on every surface a scene can show (canvas, card, primary
  button, dialog).
- **It must not look like a state the kit already has:** not the focus ring, not an error outline, not a selected
  row, not the red unread badge, not the "new" dot.
- It may carry a short tag ("Press here", "Type here", "Drag this"). ⚑ Say whether the tag earns its place or whether
  the ring alone is clearer.
- **Motion:** it may draw the eye once when the step arrives. It does not pulse for ever. Under reduced motion it is
  simply there.
- Everything else in the scene steps back while the spotlight is on. Say how (dimmed, desaturated, nothing), within
  AA contrast for the text that stays readable.

### 5.3 The scene set

`sample-data.json` has nine guides written out in full, three for each role, with a scene for every step: 30 steps,
30 scenes. Each scene entry names the piece of the interface (`shows`), the kit components it is made of
(`made_of`), the data to put in it, and the control to mark (`spotlight`). Draw all of them. They cover the kinds
the rest of the guides will need:

| Kind | Examples in the set |
| --- | --- |
| A sidebar item | Join Class, Create Class, TSRs under TA Review |
| A button on a page | Request to Join, Upload Roster, Add Assignment, Add Zoom link |
| A table row and its action | the TSR row with Start; a roster row |
| A form in a dialog | Join Class, Add New Class, Create Assignment, the Zoom link |
| A field being filled | the class code, Went well and To improve |
| A control being moved | the Contribution sliders reaching 100% |
| A choice among a few | Present, Late, Absent; Draft or Published |
| A result | Submission Received; Join Zoom on the card; "4 / 4 present" |

Then write **the rules for a new scene** as a short guide the codebase can follow without you: how much to show,
what to crop, where the spotlight may sit, the fixed sizes, what never appears in a scene. The codebase will draw the
scenes of the other fifteen guides from that guide (§9 lists them).

### 5.4 The guide card

One guide in the page's list. It opens the guide.

- An icon from the app's set (lucide; the sample names one for each guide), the title, and one line saying what you
  will have done at the end ("Your weekly peer review, sent to your TA").
- ⚑ How long it is: "3 steps". Say whether that helps or is noise.
- The whole card is one button. Hover, focus, pressed, and the phone layout.
- No "new", "popular" or "recommended" marks, and no thumbnails of scenes, unless you argue for one.

### 5.5 The Start here row

⚑ The top of the page holds the three guides a new person in that role does first, **in order**, numbered 1, 2, 3,
so a first visit has an obvious first press. The rest sit below under one plain heading ("Everything else").

- The three must read as a sequence (do this, then this), and as more important than the cards below, while being
  the same kind of thing: a guide that opens the same player.
- Phone: say whether the three stack or scroll sideways.
- No ticks and no "done" state: nothing is remembered about what a reader has opened.

### 5.6 The guide player

An opened guide. One step on screen at a time.

```
Submit a TSR                                        step 2 of 4   [x]
---------------------------------------------------------------------
Slide each teammate's Contribution until the total is 100%.

  +- Assignments · TSR 3 -------------------------------------+
  |  Rhea Castellanos (You)   [=======|-------]   30%         |
  |  Jonah Whitfield          [======|--------]   25%   <- spotlight
  |  Mei Okafor               [======|--------]   25%         |
  |  Tomas Lindqvist          [=====|---------]   20%         |
  |                                        Total 100%         |
  +-----------------------------------------------------------+

[ Back ]  [ Next ]                               Take me there ->
```

- **The step:** its sentence, large and first; then its scene. Nothing else. No paragraph, no "tip", no "note".
- **Where you are:** the step's position ("step 2 of 4"). The kit has a Stepper with a compact form; say whether the
  player should use it or whether its labelled steps are too heavy for two to four unnamed steps, and what replaces
  it.
- **Back and Next.** On the last step, Next becomes the guide's closing action (⚑ "Done", which closes the guide).
  Left and Right arrow keys move between steps; say whether that is right.
- **"Take me there"** is on every step and opens the place the guide is about: a page, or a dialog such as Join
  Class. It closes the guide. The guide does **not** follow the reader there (§1), which is why a guide has at most
  four steps and why the scenes must be memorable. Say how the button and Next share the footer without the reader
  wondering which one to press, on a desktop and on a phone.
- **A step can be conditional:** the TSR's last step exists only for the team's scrum master. ⚑ Such a step carries
  a small tag ("Scrum masters only") and stays in the count for everyone.
- **The container.** ⚑ The codebase proposes the kit's Drawer from the right, so the list stays in view behind it
  and closing returns the reader to where they were. The alternatives are the card opening in place, a Modal, or a
  page of its own at `/app/help-center/<guide>`. Choose, and say why. Whatever you choose, each guide has an address
  of its own, so an empty state elsewhere in the app can link straight to "How do I join a team?".
- **Changing step:** the sentence and the scene change together, with one short move from the Motion section; the
  frame does not resize. Focus goes to the new sentence and it is announced with its position.
- **Phone:** full width, the footer pinned, the scene never wider than the screen.

### 5.7 The page

`/app/help-center`, in the app shell (sidebar, header "Help Center").

```
Help Center                                        Student · CSE 115A
Short guides for the things you do here.

Start here
 [1 Join your class]   [2 Find a team]   [3 Submit a TSR]

Everything else
 [See your TA meeting] [Use the scrum board] [Write a team document]
 [Start your own project] [Message someone] [Add your calendar] [Get Discord reminders]

Still stuck?  Contact us ->
```

- One screen of cards at desktop width for the longest set (ten guides). No search, no categories, no left-hand
  contents list: with ten guides they cost more attention than they save. Say if you disagree.
- **The Contact link** closes the page: one line and one link, opening `/contact` in a new tab. It is the way out for
  someone the guides did not help, so it must be findable without competing with the guides.
- **Loading:** the role is not known for a moment while the classes load. Skeleton cards, never a flash of another
  role's set.
- ⚑ The slug may cross the foot of the page once (the kit's `Slug`), as it does on an empty page. Use it or leave it
  out; do not draw a new mascot.

## 6. States to show

- **The page:** student, TA and instructor sets; no class selected (student account, and an account that can create
  classes); "View class as student"; loading. Desktop and phone, light and dark.
- **The guide card:** at rest, hover, focus, pressed; a title that wraps to two lines; in the Start here row with its
  number.
- **The player:** a first step (Back absent or off: your call), a middle step, the last step, a conditional step, a
  four-step and a two-step guide, the move between two steps, reduced motion. Desktop and phone, light and dark.
- **The Scene:** every scene of the nine guides; one at its narrowest; one whose contents are a dialog; one whose
  contents are a wide table.
- **The Spotlight:** on a primary button, an outline button, a field, a table row, a sidebar item and a slider thumb,
  on canvas and on a card, in both themes; with and without its tag; arriving, and under reduced motion.

## 7. Actions

| Action | Result |
| --- | --- |
| Press a guide card | the player opens on step 1; the address becomes the guide's |
| Next / Back, Right / Left | the next or previous step |
| Done (last step), the close button, Esc | the player closes; focus returns to the card |
| Take me there | the player closes and the app opens the guide's page or dialog |
| Contact us | `/contact` opens in a new tab |
| Open a guide's address directly | the page opens with that guide's player open |
| Open the address of a guide that is not in your role's set | the page, with no player (no error, no mention of the guide) |

There is nothing to save, so there are no error states beyond the app's own failure to load the page.

## 8. Kit additions we expect

- **Scene** and **Spotlight** are the likely kit components: an empty state, a What's new entry or the landing page
  could each use a small inert picture of the interface. Tell us in `NOTES.md` whether they belong in the kit or
  stay with the Help Center.
- **The guide card** may be the kit's Card with `onClick`; say if it needs anything Card lacks.
- **The player's step position**, if it is not the Stepper.
- No new icon set, illustration, font or image.

## 9. Data (as the page will receive it)

Guides are files in the repository, as the release notes are, not rows from an API. `sample-data.json` uses the
shape the codebase expects to build:

- `sets.<role>`: `start_here` (three guide ids, in order) and `more` (guide ids, in order), for `student`, `ta` and
  `instructor`.
- `guides.<id>`: `title`, `outcome` (the card's one line), `icon` (a lucide name), `open` (what "Take me there"
  opens: `{ "to": "/app/assignments" }` or `{ "dialog": "join-class" }`, with its `label` for the scene's place
  name), and `steps`.
- A step: `text` (the sentence, with `**bold**` around a control's name), `scene` (an id in `scenes`), and
  optionally `only` (the tag of a conditional step).
- `scenes.<id>`: `place`, `shows`, `made_of`, `data` and `spotlight`, as in §5.3.
- Guides listed with `"steps": null` are cards only this round: draw the card, not the player.
- `readers` holds the demo bar's six readers (§4), `sample` the invented class, team and people every scene
  draws from, `contact` the footer's line, and `limits` the counts of §3.

## 10. Questions we leave to you (answer in NOTES.md)

1. What makes a Scene read as a picture and not as the interface, at a glance, in both themes?
2. The Spotlight: ring, tag, both? How does it stay apart from focus, error and selection?
3. The player's container: Drawer, in place, Modal or its own page?
4. How do Next and "Take me there" share the footer so that neither is pressed by mistake?
5. Step position: the Stepper's compact form, dots, a count, a bar?
6. Does the Start here row earn its place, and does it survive the day a role's first three things change?
7. Is "3 steps" on a card useful?
8. How should the codebase keep a scene honest when the real page changes? (We can name, for each scene, the
   component it depicts; tell us what else would help.)
9. Anything in §2 that the screens make awkward. The decisions are settled, but we want to hear it: in particular
   whether a TA, who also has the student pages in their sidebar, is short-changed by seeing TA guides only.
10. Where would you go further for the reader of §2.6 than this brief dares?

## 11. Deliverables

1. `ui_kits/grepthink/help-center.html` with its screen component: the page in the app shell, with a demo bar that
   switches the reader (student, TA, instructor, no class, preview), the open guide and its step, the theme, the
   viewport and reduced motion. Rendered from `sample-data.json`.
2. The components (the Scene, the Spotlight, the guide card, the Start here row, the player), each as `.jsx` +
   `.d.ts` + `.prompt.md`, with one CSS file of BEM `.gt-*` classes and `var(--gt-*)` tokens only, and a gallery of
   every state in §6.
3. The 30 scenes of the nine guides, each a small component built from the bundle's exports, and **the scene guide**
   of §5.3 as `design_handoff_help_center/SCENES.md`.
4. `design_handoff_help_center/README.md` (overview, decisions, the page, component specs with exact values,
   interactions and keyboard, states, tokens, motion, the class names the port should keep) and `NOTES.md` (your
   decisions, your answers to §10, kit additions, questions for the port).
5. Leave the code-built parts of the project untouched: `README.md`, `tokens.*`, `components/**`. Put this round's
   work beside them, as the earlier `design_handoff_*` folders are, and this brief under
   `uploads/2026-12-28-help-center/`.
