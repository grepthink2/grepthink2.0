# Prompt for Claude Design — availability and the meeting-time finder, a mockup round, 2027-01-02

Attach `README.md` and `sample-data.json` from this folder, then send the text below to the "GrepThink Design
System" project.

---

Design two connected pieces for GrepThink: **availability**, where a student paints the typical week they can
meet in, and the **meeting-time finder**, where a team gets a few ranked times, sees when everyone is free,
proposes times and agrees on one, which becomes a team meeting. Use the kit as it is published. The attached
`README.md` (2027-01-02) is the brief.

This is a mockup round, before any spec: the maintainer wants to see both pieces and react to them. So:

- §2.1 is what the maintainer decided and is binding. §2.2 is what the brief assumed: design to it, and tell me
  where the screens argue with it. Item 16 (a time marked In person also counts for a virtual meeting) is the
  one I most want tested.
- §6 is the heart of the round. when2meet and Timeful start from a poll and a blank grid. This starts from a
  standing availability and a calendar GrepThink already knows, so the finder opens on an answer. Make that
  visible: three times with their reasons first, the TA meeting and the deadlines already on the week, in person
  or virtual as part of each answer, and a proposal that ends as a real meeting.
- §5.2 is the hardest screen: a phone, one day, a single strip painted by dragging, on a page that still
  scrolls, with time-range chips and a typed time as the same data.
- §5.8 is the densest: one cell has to carry a count, "if needed", the mode, a blocked time, a proposal and a
  suggestion, with nothing told by colour alone.
- §3's rules decide acceptance: the kit only, the vocabulary (never "slot", never "poll"), the motion grammar,
  both themes, and no state by colour alone.

`sample-data.json` is one class (CSE 115A, Winter 2027, UC Santa Cruz; names invented) and one team of five, each
with a typical week, and what GrepThink knows about the week of 2027-01-26. It has a case per situation:
`everyone`, `first_time`, `two_missing`, `stale`, `in_person_90` (no time has all five), `midterm_week` (two
people's week is different), `weekly`, `ai_off` (no reason lines), a proposal under each of the three rules
(`proposal_majority`, `proposal_lead_decides`, `proposal_count`), `scheduled_weekly` and `staff`. Compute the grid
from the people's ranges; take the suggestions from the case. In the `staff` case show counts only, whatever ids
the data holds.

## Deliver

1. `ui_kits/grepthink/availability.html`: the availability page in the app shell, clickable, on the published
   bundle and tokens. Painting, erasing, the chips, a typed time, the override and the keyboard path work on the
   page's own state.
2. `ui_kits/grepthink/meeting-finder.html`: the finder in the app shell, rendered from the sample data. Proposing
   and answering work on the page's own state under each of the three rules.
3. A demo bar on both: the data case, who is looking, the team's rule, the theme, the viewport and the clock.
4. A gallery of the states in brief §7 that the clickable pages do not reach.
5. `design_handoff_availability/NOTES.md`: your decisions, your answers to brief §10, the kit additions, what you
   would change in §2.2, and what you are unsure of.
6. Leave the code-built parts of the project as they are (`components/<Name>/`, `components/bundle.*`,
   `tokens.*`): put this round's work beside them.

No component specs with exact values yet. Those come in the round after the spec.

## Acceptance

- On a desktop she can paint Tuesday 2 to 5 PM as Free and In person, paint Tuesday evening as If needed and
  Virtual, erase half an hour, and do all of it again by keyboard.
- On a phone she can do the same for one day by dragging along the strip, by a chip and by typing two times, and
  the three agree. The page still scrolls.
- She can say next week is different, change it, and return to her typical week.
- The finder opens on three ranked times without her filling anything in. Each says who is free, who is "if
  needed", who can't, whether it is in person or virtual, and why it was picked.
- The week below shows the TA meeting as a blocked time with its name, and "TSR 3 due" on its day.
- With two teammates missing, the page names them, says the times are for the other three, and offers one Nudge.
- She can propose two times, a teammate can answer Works and Can't, and under each of the three rules the page
  says what is still needed and what happens at the number.
- A weekly meeting shows as one row with "Cancel a week", and a cancelled week reads "Cancelled".
- Staff see counts and no names.
- Nothing is told by colour alone: the states, the modes, a blocked time, a proposal and a count all survive
  greyscale.
- Built from the kit: no kit block re-declared or copied into feature CSS, no hand-built button, field, dialog,
  menu, alert or toast. Anything new is a kit addition first, named in `NOTES.md`.
- The words "slot", "poll", "heatmap", "AI" and "smart" appear nowhere in the interface.
- Every state in brief §7 appears, at desktop and phone width, in light and dark.
- No raw hex in any CSS. WCAG 2.1 AA, touch targets of at least 44px on phones, reduced motion honoured.
