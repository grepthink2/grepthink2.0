# Brief for Claude Design — availability and the meeting-time finder, a mockup round, 2027-01-02

**From:** the grepthink2.0 codebase (beta at `e004a35e`) · **To:** the "GrepThink Design System" Claude Design project
**Sample data:** `sample-data.json` in this folder.
**Answer with:** two clickable mockup pages, a gallery and a `NOTES.md` (§11).
**Status:** there is no spec yet. This round is a mockup for the maintainer to react to *before* the spec is
written. §2 separates what the maintainer decided (binding) from what this brief assumed (yours to challenge).

## 1. What we are asking for

GrepThink runs the UCSC CSE 115 series: students work in teams of about five for a quarter. Two things are hard
for them today, and GrepThink helps with neither:

- **Finding a time the team can meet.** A team's Product Owner can schedule a team meeting (a title, a date, a
  time, a room or a Zoom link), but has to find the time somewhere else: a group chat, when2meet, Timeful.
- **Knowing when anyone is free at all.** GrepThink stores nothing about when a student can meet.

We want two pieces, designed together:

1. **Availability.** Each student fills in a typical week once: when they are available, when they might be, and
   whether that time is in person or virtual. It belongs to the student's account, so every team and class
   they are in uses the same one.
2. **The meeting-time finder.** On a team's page, anyone on the team asks for a time (a length, in person or
   virtual, once or weekly). GrepThink answers with a few ranked times, each with its reason, above a heatmap
   of the whole team's week. Anyone can propose times, teammates answer, and the team's rule turns an agreed time
   into a real team meeting.

Teammate matching by availability and importing busy times from Google Calendar come later and are not in this
round (§2.3).

The maintainer's question to you, in their words: *"I want this to be truly modern beyond timeful.app."* §6 is our
answer; push on it.

## 2. What is settled, and what is assumed

### 2.1 Decided by the maintainer (binding)

1. **Entering availability.** On a desktop: a paint grid, a week at once. On a phone (§5.2, the maintainer's own
   design):
   - **One day is one vertical bar,** 9 AM at the top to 9 PM at the bottom, marked at 9 AM, 12 PM, 3 PM, 6 PM
     and 9 PM, and filled by dragging.
   - **The day changes from a horizontal control** above the bar.
   - **"Same as…"** fills the day from another one, and it **reuses the day control**: choosing it turns that
     control from picking the day to edit into picking the day to copy, with only the days that have something
     filled left to pick.
   - **Three dots above the bar and three below it** open a clock dial: two hands sweep a sector, an **AM / PM**
     control of two concentric discs sits beside the dial with the common one chosen, and a plus adds the range.
   - **Each day's ranges are a small list** under it, each with its time and a cross that removes it.
   - A time can also be typed.
2. **Two fills:** Available and Might be. Time left unfilled is Busy.
3. **In person or virtual:** a toggle with those two options on the time a student paints.
4. **A typical week, with an override:** a student can say "this week is different" and give that week its own
   availability. GrepThink **nudges around midterm and finals weeks**.
5. **When a student is asked:** when they join a team, as one step they can skip. Then **a nudge after every
   sprint**, which the student can turn off in Settings.
6. **One availability per account,** not per class.
7. **The finder answers first:** ranked suggestions on top, the heatmap below. The ranking and each time's reason
   come from Clef 2, the model GrepThink already uses on Cloudflare.
8. **The finder holds what GrepThink already knows against a time,** and says why a time is out.
9. **Teammates who have not shared theirs:** results stand for those who have, the missing are named, and there is
   one "Nudge them" action.
10. **Proposals.** Anybody on the team can propose times, and **proposals show on the heatmap**. How a proposal is
    decided is a team setting with three options:
    - the Product Owner or the current Scrum Master decides;
    - more than half of the team agrees (the default);
    - a number the team sets, out of its size, agrees.
11. **Once or weekly.** A weekly meeting recurs for the rest of the term.
12. **Who sees what:** teammates see each other's full availability. Staff see only the team's combined heatmap.
13. **Staleness:** availability last updated before the class began counts as stale. Everyone's shows how long
    ago it was updated.
14. **No Google Calendar in this round,** and no place reserved for it.

### 2.2 Assumed by this brief (challenge any of it in NOTES.md)

15. **One gesture per fill on a phone.** A drag fills Available. A tap on a filled block turns it to Might be, and
    another tap clears it. There is no brush to pick. A desktop has an eraser and no Busy brush (§10.2).
16. **In person includes virtual.** A time marked In person counts for a virtual meeting too; a time marked
    Virtual counts for virtual meetings only. The maintainer asked for two options; this reading of them is ours.
17. **The grid:** 30-minute steps, Monday first, 8 AM to 10 PM shown, with the rest of the day one action away.
18. **Times are shown in the viewer's zone,** with the campus time beside them when the two differ, as the Home
    schedule does.
19. **Availability is a page of its own** (`/app/availability`), reached from the profile menu, from the step
    after joining a team and from the finder. The Settings dialog is too small for a week.
20. **The finder is a page under the team** ("Plan a meeting"), reached from the Team meetings card on the team's
    page, beside today's "Add one".
21. **The finder's inputs:** a length (30, 45, 60, 90 or 120 minutes), In person / Virtual / Either, Once or
    Weekly, a window for a one-off (the next seven days by default), and optionally who must be there.
22. **Three suggestions.** Each shows the day and time, in person or virtual, who is available, who might be,
    who can't, and one reason line. The reason names no student: it speaks in counts and roles ("All five of you
    are available, in person. It starts 30 minutes after your TA meeting."). With the model off, the times are ranked
    by count and the reason line is absent.
23. **What blocks a time, and what only marks the day.** The team's TA meeting, its other team meetings and its
    final review block a time. Deadlines, sprint starts and ends, office hours (optional to attend) and the
    class's midterm and finals weeks are marked on the day and block nothing.
24. **A proposal** holds one to three times, a title, and a room or a Zoom link. Teammates answer each time with
    Works or Can't. It ends when a time is scheduled, when its proposer withdraws it, or when its last time has
    passed. Under the majority and the set-number rules, the first time to reach the number is scheduled by
    itself and the others close. Under "the Product Owner or Scrum Master decides", answers are advice and that
    person presses Schedule.
25. **A scheduled time is a team meeting,** the object that exists today: it appears on Home's schedule, in the
    calendar subscription and in the team's chat reminders. A weekly one shows "Weekly · Tue", and a single week
    of it can be cancelled.
26. **The team's rule is set by the Product Owner** in the team's Edit dialog, on its Meetings tab.
27. **The student's nudges are two toggles** in Settings → General: "After each sprint" and "Before midterms and
    finals", both on.
28. **Stale availability still counts** in the finder. It is marked ("From last term"), and Nudge covers it.
29. **Staff** (the class instructor, the team's Meeting TA) see the heatmap with counts and no names, and no
    proposals' answers by name.
30. **An override** copies the typical week for one Monday-to-Sunday week, to be edited. It ends by itself when
    the week does.
31. **The day control is the week itself:** seven small bars, Monday to Sunday, each a picture of that day's
    fill. Tapping one, or swiping the large bar sideways, changes the day.
32. **The bar fits the screen and never scrolls,** so a vertical drag can only mean "fill". A bubble beside the
    thumb shows the range as it grows.
33. **AM / PM sets the start hand.** The end is the next time the end hand's hour comes round, on the same day,
    so a range across noon needs no second control. The dial opens on AM from the dots above the bar and on PM
    from the dots below it.
34. **In person or virtual on a phone** is a two-option control at the bottom of the screen, in thumb reach: it is
    what the next drag fills as. Each block carries its mode's icon.
35. **The list sits under the bar at all times,** not only inside the dial. It is also how a screen reader or a
    keyboard edits a day.

### 2.3 Out of scope

Matching students to teams by availability, Google Calendar or any calendar import, lectures and class
timetables, instructor controls for midterm and finals weeks, attendance at team meetings, moving a single
occurrence of a weekly meeting, and the TA's weekly meeting time (staff set it elsewhere).

## 3. Rules for the round

- **The kit only.** Button, IconButton, the fields, SegmentedControl, Toggle, Checkbox, RadioGroup, Dropdown,
  DatePickerField, Menu, Popover, Modal, ConfirmDialog with InlineConfirm, Drawer, Alert, Toast, Tooltip,
  InfoPopover, EmptyState, Badge, Tag, FilterChip, Avatar with AvatarGroup, PersonLink, Card, Tabs, Stepper,
  Skeleton, Fold and the rest come from the kit as it is published. No kit block re-declared in feature CSS, no
  hand-built button, field or dialog. Anything new is a kit addition first (§9).
- **Vocabulary.**
  - "Availability", "typical week", "Available", "Might be", "Busy", "In person", "Virtual", "AM", "PM".
  - "Suggested times", "proposal", "Works", "Can't".
  - Say "time", never "slot": in GrepThink a slot is a final-review slot or a TA's weekly meeting slot.
  - "Team meeting" (this feature makes them) and "TA meeting" (the weekly one with the Meeting TA) are
    different things. "Product Owner" and "Scrum Master" in prose.
  - The interface never says "poll", "heatmap" (say what it shows: "When everyone is available"), "AI" or "smart".
- **State is never colour alone.** The two fills, the two modes, a blocked time, a proposal and a count of
  people must each be readable without colour: a pattern, a numeral, a label or an outline. WCAG 2.1 AA, every
  action by keyboard (painting included), touch targets of at least 44px on phones.
- **Light and dark.** Tokens only (`var(--gt-*)`), no raw hex. Both themes for every state. A scale for "how many
  are available" is new: propose it as tokens.
- **Motion** stays inside the product's motion grammar: its tokens only, `transform` and `opacity` only, nothing
  moving while the user is still, none under reduced motion.
- Flat and calm. Students open this between classes, on a phone. No illustration, no tour, no celebration when
  a meeting is scheduled.

## 4. Who sees what

| Viewer | Availability | The finder for a team |
| --- | --- | --- |
| A student, their own | paints and edits it; sets their nudges | – |
| A teammate | reads each teammate's full availability | the suggestions, the heatmap with names, proposals; proposes and answers |
| The Product Owner | as a teammate | as a teammate, and sets the team's rule; under "decides", presses Schedule |
| The current Scrum Master | as a teammate | as a teammate; under "decides", presses Schedule |
| The team's Meeting TA, the class instructor | nobody's own | the combined heatmap with counts, no names; read only |
| Anyone else | nothing | nothing |

## 5. Screens

### 5.1 Availability on a desktop

A week, Monday to Sunday, 8 AM to 10 PM, in 30-minute steps. The student drags to paint.

- **What is being painted** is two choices: the fill (Available or Might be) and the mode (In person or Virtual),
  plus an eraser. §10.2 asks how four combinations stay one gesture.
- **Reading it back:** a painted block shows its state and its mode without colour alone, and adjacent cells of
  the same kind read as one block with its start and end time.
- **Keyboard:** arrow keys move a cursor, Space paints the cell, Shift with an arrow extends. Say so on the page
  once, quietly.
- **Saving** is by itself, with the kit's saved / saving / failed pattern. "Updated just now" afterwards.
- **A summary** beside the grid: hours available in person, hours available virtually, hours that might be, and
  "Clear the week".
- The header holds the override (§5.4) and a link to the two nudges in Settings.

### 5.2 Availability on a phone

This screen is the maintainer's design (§2.1 item 1). It should feel like nothing else: a day is something a
thumb fills, and the week is always in view.

**The day bar.** One vertical bar is one day: 9 AM at its top, 9 PM at its bottom, with marks at 9 AM, 12 PM,
3 PM, 6 PM and 9 PM beside it. It fits the screen and never scrolls.

- **A drag fills** from where the thumb lands to where it lifts, as Available, in half-hour steps. A bubble
  beside the thumb shows the range while it grows ("2:00 – 4:30 PM").
- **A tap on a filled block** turns it to Might be. Another tap clears it. A tap on empty time fills half an hour.
- Available and Might be differ by more than colour (a solid fill and an outlined one, say), and each block
  carries its mode's icon.
- **In person / Virtual** sits at the bottom of the screen: what the next drag fills as.

**The week ribbon.** Above the bar, seven small bars, Monday to Sunday, each a picture of that day's fill. The
day being edited is marked. Tapping a small bar, or swiping the large bar sideways, changes the day. The week is
in view the whole time a day is being edited.

**"Same as…".** One button under the bar, and no second screen: it borrows the week ribbon.

- Pressing it turns the ribbon from "pick the day to edit" into "pick the day to copy". The button stays
  pressed, and a short label over the ribbon says "Copy from".
- **Only the days that have something filled can be picked.** The empty days and the current day fade back and
  do nothing. The small bars grow a little, so their fills can be told apart.
- Tapping a day fills the current one from it, and the ribbon goes back to picking the day to edit. If the
  current day already had something, it is replaced, with Undo in a Toast.
- Pressing the button again cancels. When no other day has anything, the button says so and does nothing.
- The same tap means two things in the two modes, so the mode must be impossible to miss: show how.

**The dots and the dial.** Three dots sit above the bar and three below it: the hours before 9 AM and after
9 PM. Either opens the dial, which is also where an exact time is set.

- A clock face of twelve hours with **two hands**. Dragging them apart sweeps a **sector**: the range.
- **AM / PM** is two concentric discs beside the dial, outside it, with the common one chosen: AM from the dots
  above the bar, PM from the dots below. It sets the start hand; the end follows as the next time its hour comes
  round (§2.2 item 33).
- The range reads in words at the dial's centre. Tapping it lets the student **type the two times** instead.
- **Plus** adds the range to the day. It is filled as Available; the list turns it to Might be.
- The dial opens out of the dots that were tapped and closes back into them.

**The list.** Under the bar, and inside the dial: the day's ranges, each with its time, its fill, its mode and a
**cross** that removes it. The bar and the list are two views of the same ranges and never disagree. A range
outside 9 to 9 shows in the list, and as a mark on the dots at that end of the bar.

**Motion** (inside the motion grammar: `transform` and `opacity` only, nothing moving while the student is still,
a plain cross-fade under reduced motion):

| Moment | Motion |
| --- | --- |
| Filling | The fill follows the thumb one to one, with no easing. On release it settles to the half hour. |
| The bubble | Fades in on touch and out on release. |
| Changing day | The bar slides sideways; the mark travels along the ribbon to the new day. |
| "Same as…" | The ribbon's small bars grow a little; the empty days and the current day fade back. |
| Picking a day | That day's fill travels from its small bar into the large one; the ribbon settles back. |
| Opening the dial | The dial grows out of the dots that were tapped. |
| Adding a range | The sector drops into the list as a new row. |

### 5.3 The step after joining a team

When a student joins or creates a team and has no availability (or a stale one), one step asks for it before the
team's page: what it is for in a sentence, the painter, "Save" and "Skip for now". Skipping leaves a quiet
reminder on the team's page and on Home, never a dialog.

### 5.4 "This week is different"

From the availability page: pick a week, and that week opens as a copy of the typical week to edit. The page then
shows which week is being edited, what differs from the typical week, and "Back to my typical week" (which
deletes the override after a confirm). A student can have several upcoming overrides, listed.

### 5.5 Nudges and staleness

Three nudges, each a notification in the header's bell and a quiet line on Home, never a dialog:

- **After a sprint ends:** "Sprint 1 has ended. Is your availability still right?" with "Looks right" and "Update".
- **Before midterm and finals weeks:** "Midterms start Monday. Is your week different?" with "Same as usual" and
  "This week is different".
- **From a teammate** (§5.9).

"Looks right" counts as an update: it resets "updated … ago". Beside every name, wherever availability is read:
"Updated 3 weeks ago". Stale: "From last term", with the kit's warning tone and its icon.

### 5.6 The finder: asking

On the team's page, the Team meetings card gains "Plan a meeting". The page opens on the inputs of §2.2 item 21,
already answered with defaults (60 minutes, Either, Once, the next seven days), so the first thing a student sees
is an answer and not a form. Changing an input re-ranks.

### 5.7 The finder: suggested times

Up to three, ranked. Each is one card:

- the day and time (in the viewer's zone), and In person or Virtual;
- who is available, who might be and who can't, as avatars with a count, and anyone who has not shared theirs;
- the reason line, when there is one;
- "Propose" (adds it to a proposal being built) and, for someone who may decide alone, "Schedule".

The first card is the recommendation and may look it. When no time has everyone, say so plainly above the cards:
"No time has all five of you. These come closest."

### 5.8 The finder: when everyone is available

Below the suggestions, the team's week as a grid: each cell says how many of the team are available.

- **How many,** with "might be" distinguishable from available, and the number readable without colour.
- **In person or virtual:** the grid follows the finder's mode; under Either it must still be possible to tell a
  time that only works virtually.
- **Blocked times** carry their reason on the cell or on focus: "TA meeting, 3:00 – 3:30 PM", "Sprint 2 planning".
  **Marked days** carry theirs on the day's header: "TSR 3 due", "Sprint 2 starts", "Midterm week".
- **Proposed times** sit on the grid as outlined blocks with the proposer's avatar.
- **The suggestions** are findable on the grid: hovering or focusing a card shows its place.
- **Picking on the grid:** selecting a range opens the same "Propose" as a card does.
- **A person:** choosing a teammate in the legend shows their own availability over the team's, read only.
- The week switcher moves through the window. A week in which someone has an override uses it, and says whose
  week is different.
- On a phone: one day at a time, the same bar and week ribbon as §5.2, read only.

### 5.9 Teammates who have not shared theirs

Above the suggestions: "Lucas and Sofia haven't shared their availability. These times are for the other three."
One "Nudge them" button sends each a notification (and a line in the team's chat, if it has one) and then reads
"Nudged today". The same line covers stale availability: "Jonah's is from last term."

### 5.10 Proposals

- **Making one:** "Propose" on a card or on a picked range starts a proposal tray that holds up to three times.
  The proposer adds a title and a room or a Zoom link (a room for In person, a link for Virtual) and sends it.
- **Answering:** each teammate gets a notification and answers each time with Works or Can't, from the
  notification, from Home, or on the finder. A time the answerer's own availability rules out says so, and they
  can still answer Works.
- **Reading one:** each time shows who answered what and what the team's rule still needs: "2 of 3 needed",
  "Waiting for Maya or Jonah to decide", "3 of 4 needed".
- **Ending:** scheduled (the time that won, and "Added to your team's meetings"), withdrawn, or passed.
- An open proposal is also shown on the team's page, in the Team meetings card.

### 5.11 A weekly meeting

With "Weekly" chosen, the suggestions and the grid are a typical week with no dates, and overrides are ignored.
A scheduled weekly meeting shows in the Team meetings card as one row ("Weekly · Tue 4:00 PM · through Mar 12"),
with "Cancel a week" (a checklist of the coming weeks) and "End it". On the Home schedule it is one row a week, and
a cancelled week reads "Cancelled".

### 5.12 Settings

- **The team's rule** (Edit dialog → Meetings): a RadioGroup of the three options; the third shows a number field
  bounded by the team's size. A line says what the rule means for an open proposal.
- **The student's nudges** (Settings → General): the two toggles of §2.2 item 27.

## 6. What should make this unlike when2meet and Timeful

Those tools start from an event: someone makes a poll, shares a link, and everyone fills in a fresh grid for it.
GrepThink knows the team, the term and the calendar, so it can do what they cannot.

1. **No poll to set up.** Availability is standing and belongs to the person. The fifth time a team needs a
   meeting costs nobody anything.
2. **An answer before a grid.** The page opens on three times and why, not on a grid to squint at.
3. **It knows the week.** The TA meeting, the final review, the other team meetings, the deadlines, the sprint
   and the midterms are already there, and a time is never suggested on top of them.
4. **In person or virtual is part of the answer.** "All five, but only online" is a real result.
5. **It ends in a meeting.** A proposal, a few taps from teammates, and the time is on everyone's Home, in their
   calendar and in the team's chat. Nothing is copied by hand.
6. **A phone is the first device, not a fallback.** A day is a bar a thumb fills, the week rides above it, and a
   dial opens for the exact time.
7. **It is honest about gaps:** who has not shared, whose is from last term, whose week is different.

Show these in the screens, not in copy.

## 7. States to show

- **Availability, desktop:** empty; a full typical week with all four combinations; mid-drag; the eraser; a
  keyboard cursor; saving, saved, a failed save; an override week being edited, with what differs.
- **Availability, phone:** the bar empty and full, with both fills and both modes; mid-drag with the bubble; a
  block tapped to Might be; the week ribbon with every day different; "Same as…" pressed, with three days
  to pick and the rest faded, and with no other day filled; the dial opened from the dots above (AM) and below (PM), a range across noon, the
  two times being typed, a bad range (the end not after the start, overlapping another); the list with a range
  outside 9 to 9; Undo after a day is replaced.
- **The step after joining a team:** first time; stale; skipped (the reminder on the team's page).
- **Nudges:** after a sprint, before midterms, from a teammate; "Looks right" answered.
- **Suggested times:** all five available; none with everyone; some not shared; stale; the model off (no reason
  lines); loading; a failed load; a team of one.
- **When everyone is available:** Either, In person only, Virtual only; a blocked time and a marked day; a proposal on
  the grid; a suggestion highlighted; a range picked; one teammate's availability over the team's; an override
  week; weekly.
- **Proposals:** the tray with one and three times; sent; each of the three rules part-way; the viewer has
  answered and has not; the viewer's own availability disagrees; scheduled; withdrawn; passed.
- **A weekly meeting:** in the Team meetings card; "Cancel a week"; a cancelled week on Home.
- **Staff:** the heatmap with counts and no names.
- **Settings:** the team's rule with each option chosen; the two nudges.
- **Phone, and light and dark,** for availability, the suggestions and the grid at least.

## 8. Actions and errors

| Action | Result |
| --- | --- |
| Fill, clear, add or remove a time | saved by itself; "Updated just now" |
| "Same as…", then a day | the current day takes that day's ranges; Undo in a Toast |
| "This week is different" | that week gets its own availability until it ends |
| "Looks right" on a nudge | availability counts as updated now |
| Change a finder input | the suggestions and the grid follow |
| Propose | teammates are asked; the proposal shows on the grid and on the team's page |
| Works / Can't | the count moves; at the rule's number the time is scheduled |
| Schedule (when one person decides) | a team meeting is made; the proposal closes |
| Nudge them | each is notified once a day at most |
| Cancel a week / End it | that week reads "Cancelled"; the weekly meeting stops after today |

| Error | Message |
| --- | --- |
| A typed time that ends before it starts | "The end must be after the start." |
| A typed time that overlaps another | the two join, and a Toast says so |
| A proposal with no room and no link | "Give a room or a Zoom link." |
| A fourth time in a proposal | Propose is off, with the reason |
| A time that has passed since the page opened | "That time has passed." on the card; it leaves the list |
| Proposing a time now blocked | "Your team has a TA meeting then." |
| Nudged already today | the button reads "Nudged today" |
| A failed save or load | the kit's Alert with the server's message and a retry; nothing painted is lost |

## 9. Kit additions we expect

- **A week grid that can be painted** and one that is only read (the team's), if they are one component.
- **A day bar** for phones: one day, filled by touch, with its marks and its dots.
- **A week ribbon:** seven small day bars that are also the day control.
- **A clock dial for a range:** two hands, a sector, AM / PM, and the two times typed as its other way in.
- **A time-range row:** a range in words with its cross.
- **A scale for a count of people** as tokens, for both themes, that survives without colour.
- Tell us which of these are kit components and which stay feature patterns.
- Not available, do not draw them: Combobox, a month calendar beyond DatePickerField's, a time picker wheel.

## 10. Questions we leave to you (answer in NOTES.md)

1. **Where availability lives:** a page (§2.2 item 19), a Drawer over whatever the student was doing, or both. And
   the shape of the step after joining a team.
2. **Painting four combinations with one gesture.** Two states times two modes, plus an eraser. A brush picker,
   a second pass for the mode, a modifier, a default mode per time of day? Show the one you rejected.
3. **The phone screen (§5.2).** The shape is the maintainer's; these are open inside it:
   - how 24 half-hour steps, the ribbon, the list and the mode control all fit a small phone with nothing
     scrolling;
   - how a block's ends are adjusted after it is filled;
   - whether the dots should also stretch the bar in place to show the early or late hours, with the dial kept
     for exact times;
   - the dial at half-hour steps: how the hands snap, and how AM / PM reads for a range across noon (§2.2 item
     33);
   - how seven days' fills stay readable at the ribbon's size;
   - how the ribbon shows which of its two jobs it is doing (picking the day to edit, or the day to copy).
4. **One cell, many facts.** A count, "might be", the mode, blocked, proposed, suggested, the viewer's own
   availability. What each cell shows at rest and what waits for focus.
5. **The suggestion card,** and what fills the reason line's place when the model is off.
6. **Where a teammate answers a proposal:** the notification, Home, the finder. Which is the main one.
7. **An override week** in the finder: how a week that differs for two of five is shown without a second grid.
8. **The finder's shape:** a page (§2.2 item 20) or a Drawer from the Team meetings card.
9. **Showing one teammate's availability** over the team's: overlaid, beside, or swapped.
10. **Anything in §2.2 the screens make awkward.** Item 16 above all: does "In person includes virtual" read as
    the maintainer's two-option toggle, or does it need a third choice?
11. **What else would make it modern** that fits §6 and a student's patience.

## 11. Deliverables

A mockup, not a port-ready handoff. No component specs with exact values in this round.

1. `ui_kits/grepthink/availability.html`: the availability page in the app shell, clickable, built on the
   published bundle (`components/bundle.js`, `components/bundle.css`, the tokens). On a desktop, painting, erasing
   and the keyboard path really work on the page's own state. At phone width, so do filling the bar, tapping a
   block, the week ribbon, "Same as…", the dial with AM / PM, the list, a typed time and the override.
2. `ui_kits/grepthink/meeting-finder.html`: the finder in the app shell, rendered from `sample-data.json`. The
   grid is computed from the people's ranges; the suggestions are the case's own. Proposing and answering work
   on the page's own state, under each of the three rules.
3. A demo bar on both: the data case, who is looking, the team's rule, the theme, the viewport and the clock.
4. A gallery of the states in §7 that the clickable pages do not reach by themselves.
5. `design_handoff_availability/NOTES.md`: the decisions you made, your answers to §10, the kit additions, what
   you would change in §2.2, and what you are unsure of.
6. Leave the code-built parts of the project untouched: `components/<Name>/`, `components/bundle.*`, `tokens.*`.
   Put this round's work beside them, as the earlier `design_handoff_*` folders are.

## 12. Data contract (provisional)

Nothing is built, so these shapes are a proposal the mockup may bend. `sample-data.json` uses them. Times are
wall-clock `HH:MM` in the person's zone; days are lower-case English names; dates are `YYYY-MM-DD`.

- **Range:** `{ day, start, end, state, mode }`. `state` is `available` or `might_be`; Busy is the absence of a
  range.
  `mode` is `in_person` (counts for virtual too) or `virtual`.
- **Availability** (one per person): `{ user_id, zone, updated_at, typical: [Range], overrides }`, where an
  override is `{ week_of, note, ranges: [Range] }` and `week_of` is that week's Monday.
- **Known** (what GrepThink holds against a time): `{ id, kind, title, day | date, start, end, blocks, who,
  detail? }`. `kind` is `ta_meeting`, `team_meeting`, `final_review`, `office_hours`, `deadline`, `sprint` or
  `busy_week`. `blocks: false` marks the day and blocks nothing.
- **Finder:** `{ repeat, length_minutes, mode, window, must_include }`. `repeat` is `once` or `weekly`; `mode` is
  `in_person`, `virtual` or `either`; `window` is `{ from, to }`, or null for weekly.
- **Suggestion:** `{ id, rank, date, day, start, end, mode, available, might_be, cant, missing, reason,
  reason_by }`.
  The four lists hold user ids. `date` is null for weekly. `reason` and `reason_by` are null with the model off.
- **Proposal:** `{ id, proposed_by, created_at, title, place: { room, zoom_url }, repeat, note, status, times,
  scheduled_time? }`. A time is `{ id, date, day, start, end, mode, works, cant }`. `status` is `open`,
  `scheduled`, `withdrawn` or `passed`.
- **Decision rule:** `{ kind, count? }`. `kind` is `lead_decides`, `majority` or `count`.
- **Nudge settings:** `{ after_each_sprint, before_busy_weeks }`.
- In the file only: `availability` lists everyone's once; a case's `not_shared` and `stale` name who to leave out
  or mark (with `stale_updated_at`). `now` is the clock to pin. A case's `viewer` is who is looking, and
  `viewer_role` is set when that is staff.
