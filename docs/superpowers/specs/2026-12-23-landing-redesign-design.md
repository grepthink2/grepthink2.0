# Landing page redesign — design (2026-12-23)

**State:** approved by the maintainer on 2026-12-23, with one change: Arsenal Bio's project in place of Oxford
Instruments'. Nothing built. §9 records what the approval settled.
**Facts from:** a read of `origin/beta` at `15c4ba32` (Appendix B). `beta` moves, so the builder confirms each
line of Appendix B again before writing the sentence that depends on it.
**Marks:** ⚑ is a call this document makes that the maintainer has not seen as a choice. §9 lists the ones worth
a look.

## 1. Intent

The page at `/` is what an instructor or a campus reads when deciding whether to run a class on GrepThink. Today
it sells things the app does not do (team formation by skill, a history of every board move, a project assistant
written in the present tense), shows a card for a feature that does not exist (milestones), and never mentions
what is new since October: a student's own AI assistant filling the board, analytics, team documents, the
schedule.

The redesign makes one argument in three words the maintainer chose: **observe** (course staff can see every
team's work), **account** (who did what is on the record), **build** (the tool gets out of the way of making
software). It then says where GrepThink is going with AI, without claiming it is there, and ends on what student
teams have built for sponsors.

It should also look like nothing else an instructor has open: the page is revealed by scrolling, with the UC Santa
Cruz slug travelling down a rail as the reader goes.

## 2. Decided with the maintainer

- The pitch is observability, accountability and ease of development, for instructors and campuses who might
  onboard.
- A continuous scroll animation drives the whole page and reveals its sections bit by bit, inside the motion
  grammar. As agreed on 2026-12-22, that means the reader's scrolling moves the page along (§5.1, the third
  approach); the page never moves the scrolling.
- The last section is a glimpse of the sponsored projects that live on `/projects`.
- One section explains how students build software with AI: "prompting and praying is not the right way to go."
  It hints at an upcoming feature in which a team sets up its project with a tech stack, a working agreement and a
  workflow.
- That section shows three planned things: a **human of record** with **provenance** (who answers for work an
  agent helped with), a **class AI policy** that switches features on or off, and review questions about the
  **gap between what was planned and what shipped**. It does not show the project compiling into the repository,
  and it does not show rules between agents.
- GrepThink has no built-in chatbot, by design. Small models that return typed decisions instead of text (the
  maintainer's "System One": Jev, Clairic) may later help through the Project assistant, and open models may
  become pluggable. The page promises neither.
- Free to use for now, with no pricing page. Single sign-on is deferred and not promised. There is no company:
  GrepThink is a project of UC Santa Cruz's CSE 115 series.
- The scrollbar: the slug trail across the app (its own handoff) and the slug rail on this page.
- The seven sections in the order of §6.1, from the sketch accepted on 2026-12-23.

## 3. Goals, non-goals, anti-goals

**Goals**

- Every sentence and every picture on the page is true of something a signed-in user can reach on `beta`, or it
  sits in the one section marked "Soon".
- Within the first screen an instructor learns what GrepThink is, where it comes from and what it costs, and has
  one action: start a class.
- Scrolling reveals the page: sections arrive once, one stage stays on screen while Observe, Account and Build
  pass, and a rail shows how far the reader has come.
- The page ends on sponsored projects, with a way to see all of them and a way to sponsor one.
- The first download does not grow (§6.8).

**Non-goals**

- Building anything the "Soon" section describes. Each is its own spec.
- The Privacy and Terms pages (`2026-12-22-trust-pages-design.md`), the app-wide scrollbar
  (`handoffs/2026-12-22-scrollbar/`), and motion inside the signed-in app (the two 2026-12-16 motion handoffs).
- Usage numbers, quotes from instructors, pricing, single sign-on, a second institution's projects.
- A new social-preview image, a dark version of the public pages, a motion library, CSS scroll timelines.

**Anti-goals**

- A claim the app cannot back. The tempting ones are listed in §4.1 and Appendix B.
- Scrolling taken from the reader: no snap, no smoothing, no hijack, nothing that scrolls the page by itself, and
  no scene tied frame by frame to the wheel.
- A "Soon" section that reads as shipped, or any wording that implies a chatbot inside GrepThink.
- Saying a past project was built with AI agents (the showcase's rule: only if its poster says so).
- A longer page than today's. Seven sections replace six; the count of screens to scroll should not rise.
- The rail as the only route to anything. It repeats links the page already has and carries no meaning alone.

## 4. What is true today

### 4.1 What the page says now, and what `beta` does

| On the page | On `beta` |
| --- | --- |
| Hero pill, "New: Scrum boards and team channels" | Both shipped before October; twelve release notes since |
| Hero card "Milestones" with percentages | No such feature |
| "Smart team formation: balance teams by interests and skills" | Instructors place students by hand, seeing each one's ranked choices. An auto-assign route exists with no screen that calls it, and it ignores skills |
| "Drag-and-drop board with a history of every move" | Every move is stored (`task_moves`), and a task shows only its last one. There is no history view |
| Project assistant: "Suggests board moves from merged PRs", "Flags stalled tasks", and a staff note, in the present tense under a "Soon" badge | Not built. Its four components are imported by the landing page alone |
| "Story points … on your team's own scale" | One of three preset scales |
| Not mentioned | The connector, analytics, team documents, the schedule and calendar feed, office hours, search, read-only boards for staff |

Three more things have a backend and no screen, so the new page does not claim them either: posting and booking
final-review slots, AI drafts on the board, and reading commits. The first has a consequence: a TA can sign up as
a team's Review TA only once the team holds a slot, so today only the instructor's appointment of a Review TA can
happen.

### 4.2 The code the redesign starts from

- `frontend/src/features/landing/`: `LandingPage` renders `Header`, `Hero` (with `FloatingCards`), `Solutions`,
  three `Spotlight` bands (scrum, messaging, assistant), `ClosingBand`, `Footer`. `landing.config.ts` holds the
  section ids, the band badges and the hero announcement.
- `LandingPage` is imported eagerly by `App.tsx`, so everything it imports is in the chunk every visitor
  downloads. `/projects` and `/contact` are lazy.
- A band is two columns from `1080px` and stacks below it; below `768px` each stage is a fixed canvas zoomed to
  fit. Stages are decoration: `aria-hidden` and `inert`.
- Motion today: text rises `16px`, cards come `24px` from their side, on an `80ms` stagger over `0.6s`; cards
  float in a loop; each band has a "moment" that repeats every seven seconds. `useInView` latches "seen" once and
  starts seen under reduced motion.
- The motion grammar's tokens (`--gt-dur-*`, `--gt-ease-*`, `--gt-travel*`, `--gt-stagger-base`, the
  reduced-motion switch) are not on `beta`. `handoffs/2026-12-22-motion-grammar-claude-design/PROMPT-code.md`
  lands them.
- Marketing values are Sass variables (`_landing-tokens.scss`, `$mkt-*`) that mirror
  `styles/tokens/marketing.css`; a test keeps the two equal. The brand book's "Marketing surface" section
  (`frontend/design-system/README.md`) describes today's page.
- The slug mark is `design/assets/slug.svg`. Nothing under `frontend/` uses it yet.
- The showcase's content is `showcase/showcase.config.ts`: five sponsored projects, four with an outcome line.

## 5. Approaches

### 5.1 How scrolling drives the page

1. **Scrubbed:** every element's position is a function of scroll position. It is the most striking, and it plays
   everything backwards on the way up, shows half-drawn scenes when the reader stops, and needs either a motion
   library in the first download or CSS scroll timelines with a second code path where they are missing.
2. **Reveal only:** keep today's fade-in per section and change the words. Cheapest, and nothing about it is new.
3. **Stepped scenes and a rail (chosen by the maintainer):** the reader's scrolling is the page's clock, and the
   page never scrolls for the reader. A rail shows progress continuously, sections arrive once, and one pinned
   stage changes scene in whole steps. It reads as one continuous journey and every frame the reader can stop on
   is a finished one.

### 5.2 What the stages show

1. **Screenshots of the app:** honest on the day they are taken, heavy, unreadable on a phone, and stale at the
   next restyle.
2. **The app's own components with sample data:** never drift in looks, and pull app code into the first
   download.
3. ⚑ **Drawn specimens in the landing's own classes (chosen):** small cards built on today's `StageCard` shell,
   each modelled on one named screen (Appendix B says which). Light, legible at any width, and able to take part
   in a scene change. Their cost is that they can drift, which is why each is tied to a screen by name.

### 5.3 Where the last section's content comes from

1. ⚑ **The showcase's own records (chosen):** three sponsored projects picked by slug, drawn with the showcase's
   card. Nothing is written twice and no claim is added.
2. **Copy written for the landing page:** freer, and a second place for a sponsor's name and result to go stale.

## 6. The design

### 6.1 The page, top to bottom

| # | Section | `id` | Rail label | Background | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Hero | `top` | Top | hero wash | live |
| 2 | Observe | `observe` | Observe | white | live |
| 3 | Account | `account` | Account | white | live |
| 4 | Build | `build` | Build | white | live |
| 5 | Building with AI | `building-with-ai` | Building with AI | alternate band | Soon |
| 6 | Run the course | `run-the-course` | Run the course | dark band | live |
| 7 | Sponsored projects | `projects` | Projects | white | live |

Then the footer. Sections 2 to 4 share one stage on wide screens (§6.3). The proposed words for every section are
in Appendix A, for the maintainer to edit; the builder takes the structure from here and the words from there.

Sections 2 to 5 and 7 open with an eyebrow, as today's bands do. For 2 to 4 it is the pitch word itself
(Observe, Account, Build), which is where a reader on any screen meets the three words. Section 5's eyebrow
carries the "Soon" badge. Each heading has one accented phrase (Appendix A).

### 6.2 The sections

**1. Hero.** Eyebrow, headline, one sentence, two actions, and one line under them saying it is free to use and
where it comes from. The primary action is "Start a class" and goes to `/instructorsignup`; the secondary, "See
the projects", goes to `/projects`. ⚑ The four floating cards go. In their place is one specimen: a small board,
three columns, a few tasks. It has the page's one "moment" (§6.3): a task moves to Done and its card gains the
line the real card shows, "Done · Jordan · just now". The hero pill is retired by setting the announcement to
`null`; the mechanism stays for the next launch.

**2. Observe.** The claim: course staff can open any team's board and see where each team stands. Scene: a sprint
burnup (scope against completed), a three-row "by team" table (tasks, points done), and a bar of which teams have
handed in a self-review.

**3. Account.** The claim: who did what, and who said what, is on the record and stays with staff. Scene: a team
self-review (the split of credit between teammates, a "Late" mark, one student not yet submitted), a row of
attendance marks, and a task with its assignee and a merged pull request. ⚑ The sketch called this step "Report
vs work". Nothing on `beta` compares the two, so that comparison moves to section 5 and this scene shows the
records themselves.

**4. Build.** The claim: a student's own AI assistant fills the board from the team's plan, and the rest of a
software project's paperwork comes from the board. Scene: a short exchange in which the assistant shows a plan
and the student approves it ("12 items added"), a task's pull-request chip, and a team document with sections
drawn from the board. ⚑ The words name Claude and ChatGPT, as the app's own connect screen does; the scene shows
no product's logo.

**5. Building with AI.** The one section about what is not built. It keeps today's treatment for that: the
"Soon" badge, the flat preview stage with its dashed tag, and a link to `/contact` for early access. Every
sentence about a planned feature is in the future tense. Its stage holds three cards:

- **A task, planned and shipped:** two short lists side by side. What was planned, what shipped, and the
  differences marked: one item not built, one item nobody planned. Under them, the named student who answers for
  the task, and one plain line on where an agent helped.
- **Class AI policy, set by the instructor:** four switches, each of which turns a feature on or off for the
  class: agents may fill the board, show where agents helped, plan-versus-shipped questions, assistant proposals.
- ⚑ **The assistant's report check:** the existing `ReportCheckCard`, showing reports that match closed work and
  one that does not. It is where "report vs work" now lives, and it is the Project assistant doing what the
  maintainer wants small models for: a proposal with its evidence, for a person to act on.

**6. Run the course.** ⚑ A dark band in the closing band's colours, because it carries the page's main call to
action. Six short items in a grid (rosters, team placement, TA meetings, office hours and schedule, final
reviews, messages), then "Start a class" and "Talk to us". Messaging loses its own band and becomes one of the
six.

**7. Sponsored projects.** A heading, one sentence, three of the showcase's cards, and two actions: "See all
projects" to `/projects` and "Sponsor a project" to `/contact`. Each card links to its project's own address.
⚑ A card gains one short line from a new optional `highlight` field on the showcase record: the project's result
where its source states one, and otherwise what the product was built to do. It is at most 64 characters, under
the same rule as every other line there: it says only what the source says. The three projects, chosen by the
maintainer, are Brinqa's, Arsenal Bio's and Dell Technologies', named by slug in `landing.config.ts`
(`attack-of-the-llms`, `experiment-visualization-tool`, `dell-lcbot`). The showcase's sentence about company
names follows the cards.

⚑ Two details of sharing the card with `/projects`. The result line shows on this page only: the showcase's own
grid stays as it is. And a project opened from this page closes onto the `/projects` list, with Back returning
here; today's card always tells the showcase it was opened from the list, which would send a visitor back to the
top of this page. So the card takes both as options.

### 6.3 Scroll and motion

The rules are the scrolling chapter of the motion brief
(`handoffs/2026-12-22-motion-grammar-claude-design/README.md` §6). What this page does with them:

**One measure.** One function turns the sections' positions into two things: which section the reader is in, and
where each section's mark sits on the rail. A section becomes current when its top passes a line 45% of the way
down the viewport ⚑. A mark sits at the scroll progress at which that happens, so the slug reaches a mark at the
moment its section becomes current and the two can never disagree. A section that starts past the end of
scrolling becomes current at the end. The measure is taken again when the page's height changes.

**Arrival.** A section arrives once, the first time it comes into view: its text as a list does (the grammar's
stagger), then its stage. Scrolling back plays nothing in reverse, and coming back plays nothing again.
`useInView` already latches this.

**The hero's moment.** Once, after the hero has arrived, at `768px` and up: the task moves from In progress to
Done as the grammar's Reorder move, the two column counts change, and the card's last-move line appears. It does
not repeat. ⚑ No card floats and no moment loops anywhere on the page.

**The pinned stage.** At `1080px` wide and up, in a viewport at least `640px` tall ⚑, sections 2 to 4 share one
stage. It sticks under the header while their three blocks of text scroll past it, and it shows the scene of the
current one.

- Each block of text is at least 70% of the viewport tall ⚑, so each scene holds the screen for about one scroll
  of the wheel.
- ⚑ A scene change is the grammar's crossfade: opacity only, `--gt-dur-fast` each way, with no travel, because the
  stage itself stays where it is. It can be interrupted, and it never queues: a fast scroll through all three
  ends on the right scene.
- The first time a scene is shown, its chart draws once (the grammar's Charts move). After that, showing it is the
  crossfade alone.
- Three small labels at the stage's foot name the scenes and mark the current one. They are part of the
  decoration.
- Below `1080px`, in a short viewport, and under reduced motion, nothing is pinned: sections 2 to 4 are three
  ordinary bands, each with its own scene as its final frame.

**The rail.** As designed in `handoffs/2026-12-22-scrollbar/README.md` §7, with these changes and additions:

- ⚑ It appears from `1280px`, not `1024px`. Below that it would sit over the page's content. The rule for the
  builder is that the rail never comes within `24px` of a section's content.
- Seven marks, one per section, labelled as in §6.1. Each is a link to its section, and the one for the current
  section carries `aria-current`.
- It crosses the dark band and the footer. Its parts keep at least 3:1 against both (the trail 3.1 and 3.5, a
  mark 4.2 and 4.7), and a mark's label sits on its own surface.
- Its `nav` comes after `main` in the document ⚑, so a keyboard reader meets the page before a second list of its
  sections.
- One passive scroll listener serves the measure, at one frame per event. It updates the current section and,
  where the rail shows, writes the trail's length and the slug's place as two custom properties. The header keeps
  its own listener, and nothing else on the page listens to scrolling.

**Values.** ⚑ The page takes the grammar's tokens as they are: `--gt-travel` and `--gt-travel-sm` for distance,
`--gt-dur-*` and `--gt-ease-*` for time, the halving stagger from `--gt-stagger-base`. The landing's own motion
values (`$mkt-reveal-*`, `$mkt-float-*`, `$mkt-moment-delay`) are deleted; the header's morph and the hover lifts
stay. The marketing surface keeps its looks (the heading gradient, tilted cards, deep shadows) and gives up its
own way of moving. If the design round on the grammar recommends larger values for the public site, they are
tokens and change in one place.

**Reduced motion.** No slug. The trail steps from mark to mark. Nothing is pinned, nothing travels, and every
section and scene is its final frame from the first render. The rail's marks still work as links. ⚑ This is
stricter than the grammar, which lets a list fade in under reduced motion. It is what the page does today
(`useInView` starts "seen"), and it means no text on a public page is ever waiting on an observer to be shown.

**Phones (below `768px`).** Text first, then the section's scene on today's fixed canvas, zoomed in steps to fit,
with every card still. No rail, no pin, no moment.

### 6.4 Header, footer, metadata

- **Header:** "Features" becomes "Product" and points at `#observe`. Everything else stays, including the
  scrolled pill and the phone menu.
- **Footer, Product column:** Get started, Team visibility (`#observe`), Accountability (`#account`), Agents and
  workflow (`#build`), Building with AI, Running a course, Projects. The Company column and the line of
  affiliation change with the trust pages, whichever lands first.
- **Old addresses:** `#solutions`, `#scrum-board`, `#messaging` and `#project-assistant` stop resolving and land
  at the top. Nothing in the app, the emails or the public files links to them. ⚑ No aliases.
- **`frontend/index.html`:** the description, and the title and description for link previews, say the new pitch.
  The preview image is open content (§10).
- **`frontend/public/llms.txt`:** the Home line says what the page now covers, and "or auto-assign" comes out of
  the staffing line, which is false today whatever happens to this page.

### 6.5 What goes

`Solutions` and its screenshot (`assets/landing/landing-preview.*`), `FloatingCards`, the three spotlight bands as
bands, the looping floats and moments, and the landing page's use of `ClosingBand` (the showcase keeps using it).
`Spotlight`, `StageCard` and the scrum stage's cards are the raw material for the new sections; whether they are
kept, renamed or rewritten is the builder's call. The assistant's other three components
(`AssistantSuggestionCard`, `StalledFlag`, `UnlinkedPRChip`) lose their only importer. ⚑ They stay where they
are: the Project assistant is still planned.

**Amended 2026-12-26:** they are removed after all, with `AssistantIcon`, because nothing renders them. Git keeps
them for when the assistant is built (`2026-12-26-test-suite-cleanup-design.md`, section 5.3).

### 6.6 Configuration

`landing.config.ts` remains the one place a non-designer edits: the section ids and rail labels, which section is
badged "Soon", the hero announcement (now `null`), and the three featured project slugs.

### 6.7 Accessibility

- Each of the seven sections is a region named by its heading. Headings run `h1` in the hero, `h2` per section.
- Every stage and scene is decoration: hidden from assistive technology and inert, so the text beside it must
  say everything the scene shows. In the pinned layout the three texts are still three sections in the document,
  in order.
- The rail is a `nav` named "On this page". Marks have a `24px` target and the accent focus ring. The slug is
  hidden from assistive technology and takes no pointer.
- Nothing on the page needs motion, a pointer or a wide screen to be read or reached.
- Contrast for new text follows the marketing tokens already corrected for it (eyebrows, badges). The policy
  card's switches are pictures of switches, not controls.

### 6.8 Weight

- The first download does not grow. The builder records the size of `index-*.js` and of the entry stylesheet
  before and after, in the pull request.
- The projects section is its own chunk with its own stylesheet, because it reads the showcase's records. It
  reserves its height while it loads, and the measure in §6.3 runs again when it arrives.
- The slug is drawn inline from the mark's paths so that tokens colour it. No image is fetched for it.
- No new dependency.

### 6.9 Brand book and design system

The brand book's "Marketing surface" section is rewritten for the new page, in the two steps of §7. With the
true page: where it applies, the sections, the looks that stay, and "reveal once; no float, no loop". With the
moving page: the rail, and the scroll rules of §6.3 written out in that section. ⚑ The marketing section states
these rules itself, since they apply to the public site alone and the grammar's own Motion section has no
scrolling chapter yet. If the design round on the grammar adds one, the marketing section then points at it.

After each step the design system is rebuilt and checked (`npm run design:build`, `design:test`,
`design:check`) and, with the maintainer's go-ahead, published to the artifact.

### 6.10 Tests

Behaviours to pin, in whatever shape fits the existing suite:

- The seven sections render in order with their ids, each a region named by its heading. Exactly one carries
  "Soon", and its stage is the preview kind.
- The hero's actions go to `/instructorsignup` and `/projects`. The pill shows only when the config has an
  announcement.
- Every stage is hidden from assistive technology and inert.
- The measure, as a pure function: mark positions and the current section for ordinary pages, for a last section
  that starts past the end of scrolling, and for a page that does not scroll.
- The pinned stage shows the current section's scene and changes with it; with reduced motion, three scenes
  render in their own bands.
- The rail: seven links named for their sections, `aria-current` on the current one, no slug with reduced
  motion, and the stylesheet hides it below `1280px`.
- The projects section: a card for each configured slug linking to that project, with its result line and
  without the "opened from the list" state, and the two actions. The showcase's own grid shows no result line.
  In the showcase's config test: every featured slug is a sponsored project with a `highlight` of at most 64
  characters.
- Header and footer links point at ids that exist on the page.
- The public pages stay light, and the marketing tokens still match their Sass copy.

At review, the pull request walks Appendix B: each claim on the page against the place that makes it true.

## 7. Order of work, and what it waits on

1. **The grammar's tokens,** if they are not on `beta` yet: the small change `PROMPT-code.md` describes.
2. **The page says true things:** the seven sections with their words and specimens, header, footer, the
   projects section, the config, metadata, `llms.txt`, the first half of the brand book's section. Sections 2 to
   4 are three ordinary bands. ⚑ Each section keeps today's one-time reveal at today's values, so what production
   shows in between is a page that arrives as it does now and no longer floats or loops. It can ship alone and
   ends the stale claims.
3. **The page moves:** arrival at the grammar's values, the hero's moment, the pinned stage, the rail, reduced
   motion, the second half of the brand book's section.

⚑ Steps 2 and 3 are better as two pull requests, so that the true page does not wait on the moving one. Both
start from `origin/beta` in a new worktree.

It waits on nothing else. The design round on the grammar may later change a value, which is a token. The trust
pages add the footer's Privacy and Terms links when they land. The app-wide scrollbar is separate; the rail does
not need it.

## 8. Left to the builder

- How one document serves both the pinned layout and the three-band layout: one copy of each scene if that is
  practical.
- The specimens' exact contents, sizes, tilts and places on the stage, and each phone canvas.
- The stage's height, its offset under the header, and the tuning of the 45% line, the 70% blocks and the
  `640px` and `1280px` thresholds, inside the rules of §6.3.
- Whether `Spotlight` is reshaped or replaced, and the file layout under `features/landing/`.
- The dark band's grid at each width.
- How the projects chunk is loaded and how its height is reserved.

## 9. Questions for the maintainer

The maintainer approved this document on 2026-12-23. That approval covers its structure, every ⚑ call, and
Appendix A as the text the page is built with. The words can change at any time without changing the plan.

Of the four questions below, the approval answered the fourth, changing one project. The first three were not
answered, so each stands at its default until the maintainer says otherwise: all five planned things are named,
the sentence about the loop is left out, and the hero's line reads "Free to use" until the instructor approves
the rest.

1. **The "Soon" section names five planned things in public:** a named student who answers for each task, a view
   of where an agent helped, review questions on planned versus shipped, a class AI policy, and assistant
   proposals. Its opening also says a team will set up its project with a stack, a working agreement and a
   workflow. Is each one safe to name before it is designed? Each "no" removes a point, and a card or a switch
   from the stage.
2. **The loop.** Appendix A proposes one more sentence there: that a task will keep its rounds of review and
   repair, since that is where the learning is. It is your point about iteration, turned into a promise. Keep it,
   or leave it out until it is designed? Until you say, it is out.
3. **The hero's line** says GrepThink is free to use and built in UC Santa Cruz's CSE 115 series. The second half
   needs the same approval from the instructor as the trust pages' affiliation sentence. Until it is given the
   line reads "Free to use", and only the projects section says where GrepThink comes from, in words the showcase
   already uses in public. The goal of saying it on the first screen waits for that approval.
4. **The calls marked ⚑ that change what a visitor sees:** no floating cards and no loops; the grammar's small,
   quick motion in place of the landing's larger one; Messaging as one of six items; the main call to action in a
   dark band before the projects; the rail only from `1280px`; the three projects and their lines. **Answered:**
   approved, with Arsenal Bio's project in place of Oxford Instruments'.

## 10. Later

- Each feature the "Soon" section describes, and the task snapshot at sprint start that planned-versus-shipped
  needs.
- Numbers and quotes, once there are real ones to show.
- A new preview image for shared links.
- A second institution on the showcase, and through it on this page.
- A history view for board moves, which would let Observe say more.

## Appendix A — proposed copy (for the maintainer to edit)

In each heading, the words in italics are the accented phrase. On wide screens the shared stage names its three
scenes at its foot: Progress · Reviews · Connector.

**Hero**
- Eyebrow: For instructors and student teams
- Headline: See *every team's work*
- Sentence: GrepThink puts each team's board, self-reviews, attendance and pull requests in one place, so course
  staff can see how every project is going.
- Actions: Start a class · See the projects
- Line: Free to use · built in UC Santa Cruz's CSE 115 series

**Observe**
- Eyebrow: Observe
- Heading: Know where *every team stands*
- Lead: Open any team's board in your class. Each sprint has a burnup of scope against completed work, in points
  or hours, and every task shows who moved it last and when.
- Points: Read-only boards for the instructor and TAs · Burnup for each sprint and the whole project · Progress
  and activity by team in Analytics, with CSV export · Who has handed in each self-review, team by team

**Account**
- Eyebrow: Account
- Heading: Who did what, *on the record*
- Lead: In each self-review a student divides the credit for the team's work between its members and writes what
  each teammate did well and could do better. Attendance, and each task's assignee and pull request, sit beside
  it.
- Points: A split of credit and written feedback for every teammate · Late and edited-late marks, and a late
  window you set · Attendance at the weekly TA meeting: present, late or absent · Final review scores and notes
  from the team's two TAs
- Note, titled "Kept with staff": Students see their own submissions and their own attendance. What teammates
  wrote stays with the instructor and the team's TA.

**Build**
- Eyebrow: Build
- Heading: Their own assistant *fills the board*
- Lead: A student connects their own Claude or ChatGPT to GrepThink. It reads the team's board, drafts sprints,
  stories and tasks from the team's plan, and adds them once the student approves. It only adds: it never edits,
  moves or deletes.
- Points: Bring a board in from another tool when a team starts, finished work included · Pull requests on GitHub
  and git.ucsc.edu linked to tasks, with their state · Sprint reports, release summaries and test reports drawn
  from the board · One schedule for meetings, reviews and deadlines, with a private calendar feed

**Building with AI**
- Eyebrow: Soon · Building with AI
- Heading: Prompting and praying is *not a process*
- Lead: GrepThink has no chatbot, on purpose. Students bring their own agents, and the plan, the record and the
  answer for the work stay with the team. Next, a team will set up its project with a stack, a working agreement
  and a workflow, and the board will hold the work to them.
- Points: A named student will answer for every task, whoever typed it · Where an agent helped will be shown as a
  fact about the work, never as a score · Reviews will ask about the gap between what was planned and what
  shipped · The instructor will set the class's AI policy, and it will switch features on or off · The Project
  assistant will propose, with its evidence, and a person will decide
- Proposed (§9, question 2): A task will keep its rounds of review and repair, because that is where the learning
  is.
- Link: Want early access? Get in touch

**Run the course**
- Heading: Everything else a project course needs
- Rosters: Import the class list, invite by email, or share a join code.
- Team placement: Students rank the projects. You place them with their choices in front of you.
- TA meetings: Give each team a TA and a weekly slot, and take attendance there.
- Office hours and schedule: Weekly office hours, and one schedule for meetings, reviews and deadlines.
- Final reviews: Give each team a second reviewer. Both TAs score the team and write notes.
- Messages: Three channels for every team: its own, one with its TA, one with you.
- Actions: Start a class · Talk to us

**Sponsored projects**
- Eyebrow: Project showcase
- Heading: What teams built *for their sponsors*
- Sentence: Companies bring real problems to UC Santa Cruz's CSE 115 series, and student teams ship working
  software for them.
- The cards' lines, each shortened from the record's own text. Brinqa's and Dell's come from their outcome.
  Arsenal Bio's source states no result, so its line comes from the record's summary and says what the tool was
  designed for:
  - Brinqa, Attack of the LLMs: Being adopted as part of Brinqa's internal text-to-BQL system
  - Arsenal Bio, Experiment Visualization Tool: Designed to replace visualizing experiments by hand
  - Dell Technologies, Dell LCBot: Finding the right documents, from several days to seconds
- Actions: See all projects · Sponsor a project

## Appendix B — every claim, and where it is true

Paths are on `origin/beta` at `15c4ba32`. "Staff" is the class's instructor and its TAs.

| The page says | True because | Where |
| --- | --- | --- |
| Staff open any team's board, read-only | The class's instructor and any of its TAs can read a board; a write is refused | `backend/app/scrum/controller.py:166-198` |
| Burnup per sprint and for the project, scope against completed, in points or hours | Two charts, each with both lines; one unit at a time | `features/scrum/pages/ScrumBoardPage.tsx:639-659`, `components/BurnupChart.tsx` |
| A task shows who moved it last and when | The card's last-move line. Not a history | `features/scrum/components/TaskCard.tsx:84-90` |
| Progress and activity by team, with CSV export | Analytics, "By team": members, messages, stories, tasks, points done. Open to instructors who created a class | `features/analytics/pages/AnalyticsPage.tsx:156-341` |
| Who has handed in each self-review | Complete and partial teams per self-review; non-submitters listed per team | `features/app/components/Modules/TsrSubmissions.tsx`, `TSRS/TSRView.tsx:512` |
| A split of credit and written feedback per teammate | The self-review form | `features/app/components/TSRS/TSRS.tsx:257` |
| Only the instructor and the team's TA read it | Read access is the instructor and the team's meeting TA; a student rereads only their own | `backend/app/assignments/controller.py:72-92` |
| Late and edited-late marks; a late window | Computed from timestamps; `accept_until` | `TSRS/tsrLateStatus.ts:36`, `assignments/controller.py:582` |
| Attendance: present, late or absent; students see their own | Three statuses, recorded by staff | `backend/app/attendance/controller.py:50,167-180` |
| Final review scores and notes from two TAs | The meeting TA scores three parts, the Review TA an overall score and notes | `features/app/pages/FinalReviewDetail.tsx:451` |
| A student's own Claude or ChatGPT fills the board after approval, and only adds | The connector's three tools; the connect screen names both | `backend/app/mcp/server.py:97-190`, `features/connector/components/ConnectorSetup.tsx:30-31` |
| Bring a board in when a team starts, finished work included | The import window, open while a board has three or fewer stories of its own | `backend/app/scrum/controller.py:67,1199` |
| Pull requests linked to tasks, with their state | One link per task, GitHub or git.ucsc.edu; open, draft, merged or closed. A merge does not move the task | `backend/app/scrum/pr_links.py:19-20`, `controller.py:913-975` |
| Sprint reports, release summaries and test reports drawn from the board | Team documents with board-derived sections | `backend/app/documents/`, `docs/agents/documents.md` |
| One schedule; a private calendar feed | The schedule on Home; the feed leaves out deadlines and sprint dates | `backend/app/schedule/controller.py:1-35` |
| Rosters: import, invite, join code | A CSV in UC Santa Cruz's format, manual add, email invites, join codes | `features/app/components/Classes/CreateClassModal.tsx`, `backend/app/classes/controller.py` |
| Students rank; you place them | The interest form and the Assign screen, by hand | `features/app/components/Project/Assign/Assign.tsx:444` |
| A TA and a weekly slot per team | Meeting TA and weekly TA meetings | `features/app/components/TAManagement/TAScheduleView.tsx:238-279` |
| Weekly office hours | Posted by staff, seen by the class | `backend/app/office_hours/controller.py` |
| A second reviewer per team; both TAs score and write notes | The instructor appoints a Review TA at any time. A TA's own sign-up needs a booked slot, which no screen can make | `features/app/pages/FinalReviews.tsx:134-140,221`, `backend/app/tas/controller.py:668` |
| Three channels for every team | Team, TA and instructor channels per project | `supabase/schema.sql:971-1013` |

**Not to be said,** each for the reason in §4.1: team formation by skill or by any automatic means; a history of
moves; teams booking a review slot, or TAs signing themselves up to review; AI drafts; a board that updates
itself from commits or merges; a custom points scale. Discord reminders are left out too: they run only where
production sets `DISCORD_REMINDERS`, which the code cannot show. The roster import reads UC Santa Cruz's CSV
format, so the page says "import the class list" and promises no other school's format.

## Amendment, 2026-12-25 — the page moves again

**State:** asked for by the maintainer on 2026-12-25, after the true page and the scrolling page were both on
`beta`. The maintainer found the result weaker than the page it replaced in polish and motion, and the slug rail
broken. This amendment changes §2, §3, §6.2, §6.3, §6.5, §6.7 and §6.8 where it says so, and adds to both
appendices. Everything it does not name stands.

### A1. What changes, and what it overrides

1. **Loops and floats come back.** §6.3's "No card floats and no moment loops anywhere on the page" is withdrawn.
   The hero's board, the burnup chart and the Building with AI band each have a moment that repeats, and the
   hero's cards and the header's pill float a few pixels. Arrivals still happen once.
2. **The rail and the slug go.** §6.3 "The rail" and the rail's parts of §6.7 and §6.10 are withdrawn, with
   `Rail`, `SlugMark` and the rail's custom properties. In their place the page at `/` draws its own scrollbar
   (A2). The slug's head on that bar waits for Claude Design
   (`handoffs/2026-12-25-slug-scrollbar-claude-design/`).
3. **The hero's board shows a workflow the app does not have.** The maintainer chose this knowing it: the board is
   drawn with a fourth column, In review, and with a pull request's failed check, and the app has neither
   (Appendix B's new rows). It overrides §1's "says only what the app does" for this one picture. No sentence on
   the page claims either: they are drawn, not written, and the picture stays hidden from assistive technology.
4. **The hero has a second card,** a team's TSR as the app's Graph view draws it, and holds in place while the
   reader's scrolling swaps the two (A4). This is a second pinned stretch beside §6.3's one.
5. **The hero's dots** fill the whole first screen evenly and, when the header becomes its pill, gather into it
   (A5).

### A2. The scrollbar

- **Where:** the page at `/` only, where `(min-width: 768px) and (hover: hover) and (pointer: fine)` holds and
  forced colours are off. Everywhere else, and in print, the browser draws its own.
- **What:** one fixed element at the right edge, in a chunk of its own. While it is mounted the page's own bar is
  invisible but keeps its room, so nothing shifts sideways when ours arrives or leaves.
- **Its place** follows the scroll position at every frame with no easing. **Its shape** follows speed: `6px` thick
  and its natural length (the viewport's share of the document, at least `48px`) at rest; up to `10px` thick and
  `1.6×` as long at `3,000px` a second. The extra length grows away from the direction of travel. The shape goes
  back to rest on a critically damped spring of about `--gt-dur-slow`.
- **It exposes** `--gt-bar-speed` (0 to 1), `data-direction` (`down` or `up`, kept at rest) and `data-held`, and an
  empty `.landing-scrollbar__head` at its leading end, for the head to come.
- **It works as a scrollbar:** the thumb drags, a click on the track pages the document. It takes no focus and is
  hidden from assistive technology; wheel, touch and keyboard scrolling are the browser's.
- **Colour:** `--gt-primary`; over the dark band and the footer it must keep 3:1 against its ground.
- **Reduced motion:** the same bar at its resting shape. Nothing stretches.
- **Nothing runs while nothing moves:** one frame loop from a scroll until the shape is at rest again.

### A3. The hero's board

Sample data throughout. One loop of about twelve seconds, then it starts again:

1. At rest: four columns, To do · In progress · In review · Done. GT-12 is in In progress with pull request `#41`
   open. GT-9 is in In review with `#38` open.
2. GT-12 moves to In review.
3. A check fails on GT-9's pull request: its chip turns red with a cross, and the line under it reads
   "Conflicts with main".
4. GT-9 moves back to In progress.
5. GT-12's pull request is merged: its chip reads "#41 merged", and it moves to Done with its last-move line.
6. A hold, then the board crossfades to its first state.

- The head carries the sprint's name, its dates as the app writes them (`sprintDates`'s form), and "Active".
- A move is the grammar's Reorder, as today: the mover lifts with the accent ring, neighbours glide to make room,
  counts crossfade.
- The loop plays wherever motion is allowed, at every width, and only while the hero is in view. With reduced
  motion the board is drawn at step 5's end and nothing plays.

### A4. The hero's second card, and the hold

- **The card:** "TSR 4 · Anylog", drawn as the app's Graph view: the team's four members down the left as writers
  and down the right as the people written about, and a line for each review. It is built from the landing's own
  classes with sample data; the app's component is not imported.
- **It answers the pointer.** A line under the pointer, or tapped, is drawn in the accent and the rest dim; a small
  panel names the pair, the contribution, and the two written answers under the app's words, Went well and To
  improve. With no pointer on it, a line is picked at random every few seconds. A line that was tapped stays
  until another is tapped or the card is left.
- **The stack:** the two cards share the hero's right side, one in front and the other showing behind it. They
  float slowly, a few pixels, as the old page's cards did.
- **The hold:** where `(min-width: 1080px) and (min-height: 640px)` holds and motion is allowed, the hero stays in
  place for about one more screen of scrolling. The board is in front for the first half and the graph for the
  second; the swap is one move of the cards, played in the grammar's time when the reader crosses the half, and
  the same move brings the board back when they return. The card that leaves slides aside and fades, goes under
  the other while nothing of it shows, and comes back in behind it, so no card is seen passing through the other
  (changed after the maintainer's first look, 2026-12-25: the first swap turned the cards over in plain sight and
  played backward on the way up, which ended abruptly). The page never moves the scroll.
- **Everywhere else** nothing is held. The card behind is a button: a tap or a click brings it to the front. Two
  small marks under the stack show which is in front.
- The graph card is in a chunk of its own, fetched once the hero has been drawn.
- Both cards stay decoration: hidden from assistive technology. The button that swaps them is real, and named
  "Show the TSR graph" or "Show the board".

### A5. The dots and the pill

- The dots are one field as large as the window, fixed behind the hero: the same `24px` grid everywhere, with no
  hole behind the headline and no edge where the hero ends.
- As the reader scrolls, the dots leave their places, gather into the pill's shape and become it; scrolling back
  gives them back. The gather follows the scroll: it is done `45%` of a window down (between `240px` and `480px`),
  which is before the hero's cards swap, and a reader who stops part-way sees it stopped part-way. It never runs
  faster than its own `720ms`, so a jump down the page plays it. (Changed after the maintainer's first look,
  2026-12-25: it first played by itself once the reader passed the header's threshold.) The motion and its
  numbers are the prototype's in `handoffs/2026-12-25-dots-to-pill/` (made with Codex, model `gpt-6.3-astra`,
  high effort, at the maintainer's request), adapted to the page.
- The ground under the dots is the page's grey with the hero's green wash, and goes white as the dots leave, in
  step with them. The hero then stands on white under the pill.
- The pill then floats: a slow rise and fall of a few pixels, in CSS alone.
- The field is a canvas in a chunk of its own. It runs no frame loop while nothing moves, when the tab is hidden,
  or once the hero is off screen. Until the chunk arrives the hero shows the same grid as a CSS background, so
  the first paint is unchanged.
- Reduced motion: no travel. The dots fade, the ground goes white and the pill appears as it does today, at the
  header's threshold.
- Below `768px` the field does what the prototype's notes say for phones.

### A6. The burnup chart and the Building with AI band

- **The burnup** (Observe's scene, on the shared stage and in its own band): its Completed line draws itself, its
  area follows, it holds, and it starts over, on a seven-second cycle as the old page's did.
- **Building with AI** stays marked Soon and in the future tense. Its three cards each have one small moment on
  the same seven-second cycle, a beat apart: on the plan card the two gaps are marked one after the other; on the
  policy card a switch turns on; on the report card the rows arrive and the row that needs a look is ringed.
- A scene on the shared stage plays only while it is the one shown, and every loop stops when its section is out
  of view.
- Reduced motion: every card at its last frame.

### A7. Weight and tests

- The files `index.html` loads must not grow past what `origin/beta` at `8e4b1a7d` loads: `694,133` bytes of JS
  (`index-*.js` `164,804`) and `122,825` bytes of CSS (`index-*.css` `115,987`). The scrollbar, the graph card and
  the dot field are lazy chunks. If the board's loop cannot fit, the pull request says by how many bytes.
- Tests: the bar's shape from speed, as a pure function, and its place from the scroll; the board's states in
  order; the graph's lines, its panel's words and what a tap does; the hold's swap at the half and back; that a
  narrow window or a touch device fetches neither the bar nor the field, and a reduced-motion reader fetches the
  bar (at its resting shape) and no field; every loop's last frame under reduced motion.
- The rail's tests go with it.

### A8. New strings (Appendix A)

**Hero, the board**
- Head: Sprint 3 · Jan 12 – Jan 25 · Active
- Columns: To do · In progress · In review · Done
- Tasks: GT-15 Invite flow copy · GT-16 Export grades CSV · GT-12 Roster API · GT-9 Attendance tab · GT-7 Login
  page · GT-8 Team channels · GT-10 Search bar
- Pull requests: #41 open · #41 merged · #38 open · #38 checks failed
- Under GT-9: Conflicts with main
- Last move: Done · Jordan · just now

**Hero, the graph**
- Title: TSR 4 · Anylog
- Sides: Wrote · About
- People: Jordan Lee · Alex Kim · Sam Rivera · Priya Shah
- Panel: *writer* about *teammate* · Contribution *n*% · Went well · To improve
- A line from a person to themselves: *name*'s self-review (the app's wording)
- Sample answers, each at most 90 characters, written for the build: specific to a software task, kind, and never
  a judgment of character. For example: Went well: "Had the roster API merged by Tuesday, with tests." To
  improve: "Ask for review sooner: #38 sat for three days."
- The swap's button: Show the TSR graph · Show the board

### A9. New rows (Appendix B)

| Drawn on the page | What `beta` does | Where |
| --- | --- | --- |
| A fourth board column, In review | Not built. The board has To do, In progress and Done | `frontend/src/features/scrum/config/scrumTags.ts`, `backend/app/scrum/models.py:15` |
| A failed check on a pull request, and "Conflicts with main" | Not built. A task's pull request is open, draft, merged or closed | `backend/app/scrum/pr_links.py` |
| A team's TSR as a graph, with a line's contribution and written answers | Built, for course staff | `frontend/src/features/app/components/TSRS/viewer/TsrGraph.tsx` |
| A sprint's dates on the board | Built | `frontend/src/features/scrum/utils/sprints.ts` (`sprintDates`) |

## Amendment, 2026-12-26 — the slug's head, the sheet of dots, and softer edges

**State:** asked for by the maintainer on 2026-12-26, after a look at the page of the first amendment. It adds to
A1, A2 and §6.3, and changes the one sentence of each that it names. Everything else stands.

### B1. The slug's head

Claude Design answered the brief (`handoffs/2026-12-25-slug-scrollbar-claude-design/ANSWER.md`, with every value),
and the page builds that answer as given. A2's "an empty `.landing-scrollbar__head`, for the head to come" is
replaced by this.

- The bar is the slug's body. Under each of its two ends is a head: a gold capsule, outlined in the mark's blue,
  with two eye stalks. The one at the end that leads slides out ahead of the bar as soon as the bar moves, and its
  stalks unfold; it goes back under when the bar rests. At rest the bar is plain green.
- How far out is a function of the bar's speed, with no clock of its own: the head is fully out by `150px` a
  second and the stalks by `300px` a second. The stalks lean back as the speed rises, and sway with the distance
  the bar has gone, so nothing moves once the reader stops.
- On a turn the head that led goes in (`--gt-dur-fast`) and then the other comes out (`--gt-dur-base`): `400ms` in
  all. The head never travels through the body.
- The pointer on the bar brings the head part of the way out, and a drag all of it. With the pointer in the bar's
  strip, or the bar held, a faint track shows, to say the strip can be pressed.
- Reduced motion: nothing comes out as the bar moves. Under the pointer or a drag, a still head fades in.
- Nothing in the bar's frame loop changed, and the head is in the bar's own chunk.

### B2. The sheet of dots

- The dots of a live stage and of the dark course band are no longer on those boxes. They are on a sheet that
  lies under the page, fixed to the reader's window, and each box is a window onto it: as the box moves with the
  page, its dots stay where they are on screen.
- A live stage is drawn as cut out of the page: its dots run evenly to its edge, which has a hairline and a
  slight shade inside it. (They used to fade towards the edge.)
- The pinned stage does not move while its three texts pass, so there the sheet moves instead: down as the page
  goes up, at about a quarter of the page's speed. This is a scroll-driven animation in CSS, with no script; a
  browser without scroll timelines shows the dots still while the stage holds.
- So that the sheet stays the window's, the pinned stage no longer rises as it arrives: it fades in where it is,
  and its scenes do the rising. This changes §6.3's "the pinned stage rises as one".
- From `768px`, on a screen, with motion allowed. On phones, on paper and under reduced motion the dots are on
  their boxes, as before.

### B3. Cards float

- Every card on a stage floats once its section has been seen: up `7px` and back with a turn of `0.6deg`, over
  six and a half to nine seconds, each card in its own time so that no two move together. On the pinned stage
  only the cards of the scene shown float.
- By `translate` and `rotate`, since a card arrives by `transform`. Never under reduced motion.

### B4. The dark band's edges

- The course band has no line at either end. Over the first and last `80px` to `160px` of it, the ground beside it
  (the tinted band above, the white section below) thins out into the band's green in eased steps, turning toward
  the band's glow as it goes, so the way between them is green and not grey.
- The band is that much taller, so its heading and its buttons are on the dark ground as before.

### B5. The pill is filled by the dots

Asked for after a look at B1 to B4: the gather still felt off, because the dark bar drew in to a solid strip early
and the dots then flew into something already filled. This changes A5's hand-over, and nothing else of it.

- As the bar takes the pill's shape its dark ground clears, more slowly than the bar moves, and is gone when the
  shape is the pill's. The pill starts empty.
- The pill's own surface comes in from the moment the first dots land in it until the gather ends, so its
  strength is how full the dots have made it.
- A landed dot is as dark as that surface. As the surface comes in over the dots they thin out by as much as
  keeps the two together at the surface's own shade, so the pill the dots have made never darkens or lightens as
  the surface takes over.
- The logo and the links are light, for a dark ground, so they are as strong as the ground under them: they fade
  with the bar's and come back with the pill's. For about a third of the gather they are faint. A reader who is
  in the header by keyboard keeps a ground and the links throughout.

### B6. Weight and checks

- The slug is in the scrollbar's chunk. The sheet, the floats and the edges are CSS in the page's own stylesheet,
  with two empty elements of markup; the pull request says by how many bytes the first download grew.
- Checked in headless Chromium only. Not checked: Safari and Firefox (a fixed box cut down by a clip or a mask,
  scroll timelines, transitions on registered properties), a real wheel or trackpad, a low-density display.

## Amendment, 2026-12-28: the dots on phones

Asked for by the maintainer. This changes A5's and B2's sentences about phones, and nothing else of them.

- The hero's dots gather into the header's pill below `768px` too, with the phone header's own sizes. The CSS
  fallback is for reduced motion and forced colours, and until the chunk arrives.
- The dots of the stages and of the course band are on the sheet fixed to the window at every width. Paper and
  reduced motion keep them on their boxes.
