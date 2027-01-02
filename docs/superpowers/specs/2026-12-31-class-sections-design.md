# Sections: one class, a roster for each section

Date: 2026-12-31. Status: agreed with the maintainer on 2026-12-31, and to be built since 2027-01-02. Sections 11 to 13
list what changed in between.

## 1. Why

UCSC can split one class into sections, such as 01 and 02, each with its own roster. The split only
helps UCSC manage enrollment. In GrepThink it is one class: one set of teams, assignments, TAs and
deadlines.

**A class holds one roster file today, and the next upload replaces it.** The dialog says so ("The new
file replaces the current roster"). For a class with two sections that means:

- **The first section disappears.** After 02's file is uploaded, students in 01 who have joined show as
  Not on Roster. Those who haven't joined are no longer listed, so Invite All misses them.
- **A student who changes section can lose their team.** They are Dropped in one file and Enrolled in
  the other. When the file that says Dropped is uploaded last, they are taken off their team, and the
  page doesn't say so.

Both were reproduced on 2026-12-31: the first with the same writes on Postgres, the second with the
backend's test double.

**Until this ships:** put both sections in one file, under one header row, and delete the Dropped row of
anyone who is Enrolled in the other section. (When an email is listed twice, the last row wins.)

## 2. What UCSC's file has

From one CSE 115B class's rosters (106 students) and a CSV export of 18 columns. Today's upload accepts the
export. UCSC keeps a waitlist for each section, so every student in its file has one.

| Column | What is in it | GrepThink |
| --- | --- | --- |
| `Section` | The section a student is in or waiting for, such as `1` | **Read from now on** |
| `Email Address` | An @ucsc.edu address for all 106 | Read today |
| `Status`, `First Name`, `Last Name` | `Enrolled`, `Waiting` | Read today |
| `Major 1`, `Major 2`, `College` | `CMPSBS`, blank, `Crown` | Later, on profiles: [#581](https://github.com/grepthink2/grepthink2.0/issues/581) |
| `Status Note` | A student's place on the waitlist: `Pos # 3` | Ignored |
| `Level`, `Select`, `Middle Name`, `Grade Basis` | | Ignored |
| `Prefs`, `Notes`, a second `Status Note` | The instructor's own columns | Ignored |
| `ID` (the student number), `Gender/ Pronoun` | | Ignored, and never stored |

A spreadsheet turns `01` into `1` or `1.0`, so GrepThink reads all three as section 01.

## 3. What changes

**The file says which section each student is in, so nobody is asked.** An upload replaces the sections
its file lists, and leaves the others alone. A class with one section works as it does now and never shows
the word.

### What an upload replaces

| The file | The current roster | Result |
| --- | --- | --- |
| Lists 02 | Has 01 | Adds 02. 01 stays |
| Lists 01 | Has 01 and 02 | Replaces 01. 02 stays |
| Lists 01 and 02 | Any | Replaces both |
| Lists any section | Uploaded before this shipped, so its rows name none | Replaces all of it, as now |
| Has no `Section` column, or an empty one | Any | Replaces all of it, as now |

Students added by hand always stay, as now.

### A row without a section

Every student in UCSC's file has one, so a blank cell is a slip, such as a row pasted in from another list.

- **The file names one section:** its blank rows belong to that section.
- **The file names several:** it is refused before anything changes, and the message says which row: "Row 12: No section,
  and this file lists more than one".
- **The file names none:** it replaces the whole roster, as now.

### The class's own total

UCSC counts a waitlist for each section. GrepThink adds them up, in the numbers the page already has:

- **All Sections** is the class. The charts, Roster Count and the Students tab count everyone once, over all sections.
  Someone enrolled in 02 and waiting for 01 counts once, as Enrolled.
- **Choosing a section in the filter shows that section:** its students, with their status there. Roster Count and the two
  charts count them, and the charts' titles say so: "Section 01 Roster Status". The Students tab stays the class's.

Nothing is stored, so every upload changes the numbers with the list.

### The question before an upload

The server reads the file first and says what it would do. Nothing changes until Upload is pressed, and a
file with a mistake is refused here instead of afterwards.

Adding the second section:

```
Upload winter-02.csv?

  Section 02    129 students    New
  Section 01    151 students    Stays as it is        [ ] Remove

                                      [ Cancel ]  [ Upload ]
```

A newer file for the first:

```
Upload winter-01.csv?

  Section 01    149 students    Replaces 151
  Section 02    129 students    Stays as it is        [ ] Remove

  Students marked Dropped will leave their teams:
  Jonah Whitfield (Tidepool), Mei Okafor (Trailhead)
  If one of them moved to another section, upload that section's file first.

                                      [ Cancel ]  [ Upload ]
```

A class with one section:

```
Upload winter.csv?

  151 students. They replace the current roster (149 students).

                                      [ Cancel ]  [ Upload ]
```

- **The numbers leave out Dropped students,** as Roster Count does.
- **Who leaves a team is always named**, in a class with one section too. The page says nothing about it
  today.
- **Remove** is for a section uploaded by mistake. Ticking it takes that section off the roster with this
  upload, and the names are worked out again. Being in a removed section takes nobody off a team.
- **When a file replaces more than its own section, the question says why:**
  - The file has no `Section` column, and the class has sections: "This file doesn't say who is in which
    section, so it replaces the whole roster: sections 01 and 02."
  - The current roster is from before this shipped, and the file leaves some of it out: "The current roster doesn't
    say who is in which section, so this file replaces all of it. 138 students on it aren't in this file. If the class
    has another section, upload its file next." When someone in the file is about to leave a team, the last sentence
    gives way to one under their names: "If the class has another section and one of them moved to it, upload that
    section's file first."

### The page

- One row per student. With two sections or more there is a **Section** column, a section filter beside the
  status filter, which the charts follow, and a Section column at the end of the class export.
- The filter's **No Section** lists whoever has none: added by hand, or not on the roster.
- A student listed as active in two sections shows both, and the better status: Enrolled, then Waitlisted.
- **Someone whose emails changed after the upload has one row.** Today they are listed twice: once from the roster, and
  once as Not on Roster.
- Only the instructor and the TAs see sections; the charts stay the instructor's. The roster a student sees doesn't
  change.
- The list scrolls sideways when it is wider than its card. Today its last column, with Remove, is cut off in a window
  narrower than about 1,230 pixels, and one more column would reach common laptop widths.

### Dropped

**A student who is Enrolled or Waitlisted in any section isn't dropped.** The upload keeps it that way: it
leaves out a Dropped row when another section lists the student as active, and removes an older Dropped row
when the new file does. So nothing else has to learn the rule: teams, reminders, the timeline and the page
go on reading `status = 'dropped'`.

One case remains. When a student moves and the *old* section's file goes in first, no roster lists them in
the new one yet. That is what the names in the question are for.

## 4. Data

One migration, expand only:

```sql
ALTER TABLE public.roster_entries ADD COLUMN IF NOT EXISTS section text;
ALTER TABLE public.roster_entries ADD CONSTRAINT roster_entries_section_valid
  CHECK (section IS NULL OR section ~ '^[0-9A-Z]([0-9A-Z .-]{0,18}[0-9A-Z])?$');
```

A number is stored with two digits (`01`), anything else in capitals (`01A`). `NULL` means the file named
no sections, or the student was added by hand. A student listed as active in two sections has two rows,
and the table already allows that. There is no table of sections, and enrollments don't carry one: a section is
something the roster says about a student.

An upload adds the new rows before it deletes the old ones. Today the old ones go first, so an upload that fails halfway
leaves the class without a roster.

Applied on DEV before the branch is tested there, and on PROD before the release that ships it.
`needs-prod-sql`. It is one transaction, and the file ends with its undo, which drops the column: the rosters stay, and
only the section names are lost until the next upload. The release is reverted first, because its code reads the column.

## 5. The API

| Route | Change |
| --- | --- |
| `POST /api/classes/{class_id}/roster` (multipart `file`) | `dry_run` answers what the upload would do and changes nothing. `remove_sections` names other sections to take off. Both optional |
| | Both answers add `sections`, `replaced` and `kept`: what the file lists, what goes and what stays, each `[{name, students}]`, with `name: null` when the file, or the roster, names no sections. Also `student_count` and `replaced_count`, how many students the file and the rows that go have, each once; `left_out`, how many students the roster loses; and `leaving_teams: [{name, project_name}]` |
| `GET /api/classes/{class_id}/roster` | For the instructor and TAs, each student has `sections: [{name, status}]`, with their status in each |

An older web client that sends only the file still works, by the same rules. Uploading stays the class
instructor's only. The client methods and the agent catalog's entries move with the routes.

## 6. Approaches

1. **A section name on each roster row, read from the file (chosen).** The smallest change that keeps
   sections apart.
2. **A `class_sections` table** that rosters and enrollments point to. Needed once a section has settings
   of its own, such as a TA, a meeting time or a deadline. Nothing asks for that now, and the table can be
   filled from the names later.
3. **Asking the instructor which section a file is** (this draft's first version). The file already says,
   and a wrong answer would replace the wrong students.

## 7. Not included

- Majors and college on profiles: [#581](https://github.com/grepthink2/grepthink2.0/issues/581).
- Sections on teams, assignments, TAs, meetings or deadlines. A team can mix sections, as now.
- Two files at once. In Create Class one goes in, and the second from the Roster page.
- Choosing a section for a student added by hand.

## 8. Where it touches

- **Backend:** a new `classes/roster_sections.py`, which works out what an upload would do. `dry_run` answers it and the
  upload carries it out, so the two can't disagree. Then `classes/controller.py` (the CSV parser, the upload, the roster
  payload, the timeline, taking dropped students off teams) and `classes/views.py`.
- **Web client:** `Roster.tsx` and a dialog of its own for the upload, `ControlBar`, `RosterList`, `PieCharts`,
  `rosterTypes`, `exportClassCsv.ts`, and the "Bring in your roster" guide.
- **`AGENTS.md`,** Vocabulary: a **section** is UCSC's split of one class, read from the roster file.
- One pull request.

## 9. Tests

- `1`, `01`, `1.0` and ` 1 ` are one section. The sample's 18 columns are accepted, two of them with the same name.
- Uploading 02 keeps 01's rows. Uploading 01 again replaces only 01's. One file with both replaces both.
- A file without sections, and rows without sections, are replaced as a whole. Students added by hand stay.
- A blank section goes to the file's only one. In a file that names several it is refused with its row, and nothing
  changes.
- Someone on 01's waitlist who gets in, drops off it, or is enrolled in 02 meanwhile has the right rows, and the right
  numbers in each section. The total counts them once.
- Someone whose emails changed after the upload is listed once.
- A student Dropped in 01 and Enrolled in 02 stays on their team when 02 went in first, and when one file
  has both, whichever row comes last. When 01 goes in first, `dry_run` names them.
- Dropped in both, they leave their team. Back in one, they are active again.
- `dry_run` writes nothing, and the upload after it does what it said.
- `remove_sections` takes off only those rows, and nobody leaves a team for having been in them.
- An upload whose new rows can't be saved leaves the old roster as it was.
- A student active in both sections has one row on the page, with both sections and the better status.
- A student who opens the roster gets no sections.
- A class with one section: the page and the export are unchanged.
- On DEV, inside a transaction that rolls back: the CHECK takes `01`, `01A` and `NULL`, and refuses an
  empty name, a space at either end and small letters. (It did on a private Postgres on 2026-12-31.)

## 10. The old GrepThink's classes

Three of them were split into two classes this way: CMPS 115 in Fall 2017, Summer 2018 and Fall 2018. Each
comes in as one class with two sections, and a student who was in both keeps both.

## 11. Amendment, 2026-12-31: what the full roster showed

The design was agreed from two sample rows. The full roster came with the same class's staffing workbook, and led to
these changes, already made above:

1. **A blank section is not an error.** Replaced on 2027-01-01, see section 12.
2. **The note about an older roster shows only when the file leaves someone out, and says how many.** Otherwise the
   instructor of a class with one section would read about sections it doesn't have.
3. **The new rows are saved before the old ones are deleted** (section 4).
4. **The API answers what goes, as well as what comes and what stays** (`replaced`, `left_out`), which the notes need.
   The roster no longer sends its own list of sections: the page reads it from the students.
5. **The list scrolls sideways** when a column would be cut off.

## 12. Amendment, 2027-01-01: a waitlist belongs to a section

Section 11's first point said that UCSC gives waitlisted students no section. The maintainer corrected it: a student waits
for one section, and the file says which. The nine rows without one are in the class's staffing workbook, where the
waitlist looks pasted in from another list. What changed above:

1. **"No section" is not part of an upload any more.** It has no row in the question and no rules of its own. A blank
   cell in a file that lists several sections is refused, as first agreed.
2. **The class has its own total.** Section 13 says where it shows.
3. **A student's sections carry their status in each,** so choosing a section shows that section's own list.
4. **Someone whose emails changed after the upload is listed once.** Today that happens in any class. It was found while
   checking how the old site's classes would look here.
5. **The migration comes with its undo** (section 4).

## 13. Amendment, 2027-01-02: no table for the total

The total was to be a table beside the roster, with a row for each section. The maintainer asked for something simpler. The
page already counts the class in its charts, so those follow the section filter: All Sections is the total, and a section
is that section. What goes is seeing two sections' numbers side by side.

## 14. Amendment, 2027-01-02: what the review and the browser showed

1. **The order of the files matters on the first upload after this ships, too.** The question told the instructor to
   upload the other section's file next, which takes a student who moved there off their team. It now says to upload
   that file first when someone is about to leave one (section 4).
2. **A student in two sections counts once in every total,** so the API answers the totals (section 5). The line over
   the names has no number: someone on two teams is named twice.
3. **A student stays one person when their address changes.** A new row takes the account from any roster row with the
   same address, and a student listed under two addresses of one account has one row on the page.
4. **The table fits a laptop.** With a Section column, the charts are narrower, and a long name or team name takes a
   second line. A narrower window scrolls, as section 11 says.
5. **The preview has an address of its own,** `POST /api/classes/{class_id}/roster/preview`, in place of the `dry_run` field
   of section 5. The site and the server go live separately. A server from before this feature ignored the field, so
   choosing a file would have replaced the roster before anyone pressed Upload.
