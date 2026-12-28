# The Help Center: short guides for each role, with pictures made of the kit

**Date:** 2026-12-28 · **Status:** draft. §3 to §8 are agreed or follow the design answer; the questions in §10 wait
for the maintainer, and each names what it would change.
**Design:** `docs/superpowers/handoffs/2026-12-28-help-center/` (the brief, `sample-data.json`, and Claude Design's
answer under `design-answer/`: its `README.md` has the exact values, `NOTES.md` the reasons, `SCENES.md` the rules
for a scene).

## 1. Why

The sidebar's Help Center item opens the public contact form in a new tab, and `/app/help-center` shows "Coming
Soon". A person new to GrepThink has nowhere to learn what their role does here. This makes Help Center a page of
short guides: a few steps each, every step one sentence and one picture, with a button that opens the real place.

The reader is a student, a TA or an instructor in a hurry who will not read a paragraph. The page is built for
someone who looks at the picture first.

## 2. Decisions

From the maintainer, 2026-12-28:

1. Help Center is a page in the app. It no longer sends anyone to Contact; a "Still stuck? Contact us" link stays
   at its foot and opens `/contact` in a new tab.
2. A reader sees only their own role's guides. No switch, tabs or filter, and nothing says other sets exist.
3. A guide is text steps with links into the app: no video, no tour on the real pages.
4. Each step has a picture built from the kit with invented data in place of a screenshot (a **scene**), with the
   one control the step is about marked (the **spotlight**).
5. The page's code loads only when the page is opened.

From the design answer, adopted here:

6. **The veil.** A scene is drawn without colour except on the marked control, which also carries a ring and a tag
   saying what the hand does ("Press", "Type here").
7. **The player is the kit's Drawer,** 560px, full width on a phone. Next and Back are in its foot; "Take me there"
   stands under the picture. On the last step "Take me there" is the primary button and Next becomes Done.
8. **Start here** is the role's first three guides as a numbered path; the rest sit under "Everything else".
9. No count of steps on a card, no search, no categories, no memory of what a reader has opened.

The codebase's own calls:

10. **Which set.** The reader's role in the selected class (`useSelectedClassRole()`, which already answers
    `student` while an instructor uses "View class as student"). With no class selected: `instructor` when
    `useAuth().canCreateClasses`, otherwise `student`. While the role is `undefined` the page shows its skeleton.
11. **A guide's address** is a path, `/app/help-center/<guide id>`, with the step as `?step=2` (from 1; absent on
    the first). An id outside the reader's set, or unknown, shows the page with no player and no message.
12. **Dialogs are opened by event,** as Settings is: `lib/openClassDialogs.ts` (`openJoinClass()`,
    `openCreateClass()`), which AppView answers with the handlers its sidebar already uses. Join Class and Create
    Class get no address.
13. **A guide without steps is not listed.** A set names every guide planned for it; the page leaves out an id that
    has no guide yet, so guides can arrive one pull request at a time.
14. **A guide belongs to one wording.** Where two roles do the same thing in different words or places ("Message
    someone", "Accept late submissions"), each role has a guide of its own id; they may share scenes.
15. **Guides are code in the repository,** in the page's lazy chunk: no API, no table, no migration.

## 3. What is built

### The kit: Scene and Spotlight

`frontend/src/components/Scene/` and `frontend/src/components/Spotlight/`, ported from
`design-answer/components/Scene.*` and `Spotlight.*` with the `gt-scene` and `gt-spotlight` blocks of
`design-answer/help-center.css`, each with its guide, preview and tests as every kit folder has. Props as the
`.d.ts` files give them. What the port must keep:

- The stage is `inert` and `aria-hidden`, takes no pointer, and turns the kit's animations and transitions off
  inside it. Its caption is read as "Picture of <place>".
- 304px high, 288px below 768px; the narrow form below 440px of its own width (a container query).
- The veil is four strips of `backdrop-filter: grayscale(1)` round the control. Where the filter is unsupported the
  picture keeps its colour and the ring still marks the control.
- The ring is measured after layout, on resize and when the fonts arrive. It arrives once and never loops. Under
  reduced motion it is simply there.

Card gets what the design asked of it, as kit changes with their own tests: a header without its rule
(`divided={false}`), the `padded={false}` with `bordered` body that still pads, and a pressed state for a card that
is a button (half a pixel, as Button).

The brand book's "Transparency/blur" line gains the scene's veil as its second use of a backdrop filter.

### The feature: `frontend/src/features/help/`

```
guideTypes.ts              Guide, GuideStep, GuideOpen, DrawnScene, GuideSet, HelpContent, HelpRole
content/index.ts           helpContent: HelpContent (sets, guides, scenes), gathered from the files below
content/sets.ts            for each role: start_here (three ids) and more (ids), every planned guide
content/guides/<id>.tsx    one guide and its scenes: `export const guide`, `export const scenes`
content/parts/<Name>.tsx   what scenes share and the kit lacks: SidebarScene, MeetingCard, Page
content/sample.ts          the invented class, team and people every scene draws from
helpModel.ts               setFor(role, canCreateClasses), readerLabel(), listed(set, guides), stepFromQuery()
components/                HelpCenter, GuideCard, StartHere, GuidePlayer, StepText
pages/HelpCenterPage.tsx   the lazy route: reads the role and the address, renders HelpCenter
help.scss                  gt-help-center, gt-guide-card, gt-start-here, gt-guide-list, gt-guide-player
```

- `content/index.ts` gathers `content/guides/*.tsx` with `import.meta.glob(..., { eager: true })`, so adding a
  guide adds a file and edits none.
- A scene is `{ place, from, says, spotlight, anchor?, draw }`. `from` is the file in `frontend/src` it is a picture
  of and `says` the words that file must still contain.
- Types follow `design-answer/components/GuidePlayer.d.ts`, with `from` and `says` added to `DrawnScene`.
- Route: `help-center/:guideId?` in `App.tsx`, lazy. The header's title covers the longer path.
- The sidebar's Help Center item navigates to `/app/help-center` instead of opening `/contact`.

### Content

The nine guides of `sample-data.json` and their 30 scenes, ported from `design-answer/scenes/`: Join your class,
Find a team, Submit a TSR (student); Set your meeting, Take attendance, Review a team's TSRs (TA); Create a class,
Bring in your roster, Create a TSR (instructor). Where the design drew the app and not the brief (`NOTES.md`,
"Where the app differs"), the port follows the app.

The other fifteen guides are written after, by role, each sentence against the real page and each scene by
`SCENES.md`. Their text is read by the maintainer in the pull request.

## 4. Rules for a guide

Two to four steps. A step is one sentence of at most 14 words, a verb first, with the control named as the screen
names it, in bold. A title is the task as the reader would ask it, at most four words. One spotlight per scene.
Invented data only. A test holds every guide to these counts.

## 5. Keeping scenes true

A Vitest test reads each scene's `from` file and fails when a word in `says` is gone, so the pull request that
renames a control fails until its scene follows. It cannot see a control that moved; `docs/agents/frontend.md`
says to look at the Help Center when a page a guide shows changes.

## 6. Accessibility and motion

As `design-answer/README.md`, "Keyboard and screen readers" and "Motion": focus goes to the step's sentence, which
is announced with its position; Left and Right change the step; nothing in a scene is reached; closing returns
focus to the card. Motion uses the grammar's tokens; reduced motion keeps the fades and drops the travel.

## 7. Not in this work

Search, categories, progress, a tour on the real pages, a scene inside another page's empty state (the design's
own suggestion, worth a later look), the public site, and any backend change.

## 8. Pull requests

1. **The kit:** Scene, Spotlight, the Card changes, the brand-book line, `guideTypes.ts`, an empty
   `content/index.ts`, and this spec with the handoff.
2. **The page:** the model, the components, the route, the dialog events. Not linked from the sidebar yet.
3. **The first nine guides:** the content files, the parts, the scene test.
4. **Ship:** the sidebar's item opens the page; `AGENTS.md` and `docs/agents/frontend.md`; a look at all three roles
   in the browser.
5. **The other guides,** one pull request for each role.

2 and 3 touch no file in common and are built side by side after 1. 4 follows both. The three of 5 only add files.

## 9. Tests

- Scene and Spotlight: inert and hidden, the caption, one ring on the target, the tag's side and its fallback, no
  arrival when `still` or under reduced motion; on React 18 too (`design:test`).
- The model: which set for each reader of the brief's §4, the label, unlisted guides, the step in the address.
- The page: one role's cards only, the skeleton, the player opening from a card and from an address, an id outside
  the set, Next, Back, the arrow keys, Done, focus back on the card, "Take me there" for a page and for a dialog,
  the Contact link.
- Content: every scene renders inside a Scene with exactly one `data-spot`; the counts of §4; the scene test of §5.

## 10. Open, for the maintainer

1. **The look.** Is the design answer (`help-center.html`) approved as drawn?
2. **Nine guides first, or all twenty-four?** This spec ships nine and adds the rest by role.
3. **A TA's set.** A TA's sidebar also has My Project, Browse Projects and Assignments. Should the TA set carry
   guides for them?
4. **The veil** uses a backdrop filter, which the brand book allows only on the modal scrim. This spec adds it as a
   named exception. It is unchecked in Safari and Firefox.
5. **Scene and Spotlight in the kit,** and the three Card changes: agreed?
