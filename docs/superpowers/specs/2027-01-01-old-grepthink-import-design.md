# Bringing in the old GrepThink's classes, teams and TSRs

Date: 2027-01-01. Status: agreed with the maintainer on 2027-01-02: Analytics without the old classes, DEV first, then PROD
before January 4. Section 9 has what was decided, and section 11 what the final files changed.

## 1. What it has to do

The old site ran CSE 115 from Fall 2017 to Spring 2026. The maintainer has a copy of its database. Its classes, teams and
TSRs move here, so that the professor keeps the history and a student who comes back finds their teams.

Taking it to PROD has to be one step that either works completely or changes nothing, and that can be taken back.

## 2. What comes in

| What | How many | Where it goes |
| --- | --- | --- |
| Classes | 40, made from 43. Three were split in two, and become one class with [sections](2026-12-31-class-sections-design.md) | `classes`, as Completed, with their dates and descriptions |
| People | 3,661, after 14 merges | Someone who has an account here keeps it. The rest get a placeholder, with the day they joined the old site: section 4 |
| Who was in which class | 4,834, of them 142 TAs | `class_enrollments`, and a roster for each class |
| Teams | 745, and 231 projects that students ranked and nobody joined | `projects` and `project_members`, with the team size and skills they asked for |
| Teams' links and posts | 299 and 161 | At the end of the project's description |
| TSRs | 114,843, the last version of each | `TSRs`, dated a minute before their deadline. The old site kept no dates, and none shows as late |
| Scrum masters | 4,169 team weeks | `scrum_master_terms`, one term a week |
| Ranked choices | 5,571 | `interest_form` |
| Project pictures | 118. That many of 170 still load | Copied into our storage first, then `projects.image_url` |
| Bios and locations | 433 and 1,165 people | Two new fields: section 6. The GitHub or LinkedIn link in 22 of the bios fills that field too |

A "post" is what the old site called a Project Update: a short note with a title that someone on the team wrote on its
page, such as "Sprint 2 Plan", "Scrum Meeting Times" or a link to the release plan. 83 teams have any, and 53 of those
have one. The old site showed posts and links to anyone signed in who opened the team's page. Here only the people of that
class can read a description.

One class's teams, those of Winter 2024's CSE 115B, come from its staffing workbook: 105 students.

## 3. What stays out

- Two classes: another professor's, for now, and one that looks like a copy of another.
- 36 teams of one person, and nine projects that are empty or a test.
- Earlier versions of a TSR, team chat, availability, requests and invitations, where TAs met, class settings, join codes,
  the skills people listed for themselves, and 579 people who are only in what is left out.
- Passwords. Our copy has none.
- **Final teams of eight 115B and 115D classes** (684 students). Students pitched and ranked projects on the old site, and
  the teams were made in a spreadsheet. We have one of the nine workbooks. The other eight classes come in with their
  projects and choices, and without teams.

## 4. People without an account here

A placeholder is an account nobody can sign in to. Supabase wants an address for every account, so it gets one that can't
receive mail (`old-1234@placeholder.invalid`), and **its profile has no email at all**. So no page shows an address,
nothing is sent, and the person's real old address stays free: they can sign up with it on the day of the import.

What happens when they come back is a feature of its own: [the outline](2026-12-31-account-emails-design.md).

## 5. To PROD, and back

One SQL file imports and another one takes it off. Both run with `psql`, because the data (20 MB) is read from files, which
the SQL editor can't do.

**Every imported row says so in its id.** `01d01d01-0004-8000-8000-000000000042` is the old project 42, and no row made
here can have such an id. So a second run is refused, the undo knows exactly which rows are its own, and an old id can
always be looked up.

1. **Look.** A file that only reads shows PROD's size, how many of the old addresses have an account there, and that none
   of these ids is taken.
2. **Dump PROD,** as in `DEPLOY.md`. The free plan has no backups.
3. **Rehearse on that dump,** in a private Postgres: import, undo, and compare every table with how it was.
4. **Import.** One transaction, while people use the site. It checks itself, shows its numbers and asks. Typing `COMMIT`
   keeps it. Any other answer, an error or a lost connection leaves PROD as it was. In the trial it took about 10 seconds.
   PROD takes longer: its server is smaller, and the files have to get there first.
5. **Look at it,** signed in: an old class, a team, a TSR.
6. **Undo, if you want to.** One transaction, and it asks in the same way.

The import refuses by itself when a number of rows isn't what the files hold, when one of our own triggers made something
for an old team (such as a chat channel), when a TSR would show as late, or when a placeholder has an email.

### How far back you can go

| When | What puts it back |
| --- | --- |
| Before `COMMIT` | Nothing to do. Nothing was saved |
| After it | The undo. Every other row stays as it is, so what people did since is kept |
| After someone changed an old row, such as a team's name | The undo takes the row off, and the change with it |
| After someone added to an old class or team, such as a document | The undo refuses, and names the tables. Opening a board or getting a reminder doesn't count |
| If all else fails | The dump. It also takes back everything everyone did since |

Once a student has come back, the undo still knows their old work and takes it off. Their account stays.

### Tried on 2027-01-01

On a private copy of our schema, with the real old data and invented users of today:

| | |
| --- | --- |
| Import, answered "no" | Every table as before |
| Import, and the connection was cut, or the terminal closed, at the question | Every table as before |
| Import, answered `COMMIT` | 7 to 11 seconds. The database grew by 55 MB |
| The same file again, by mistake | Refused, and nothing was there twice |
| 91 rounds of sign-ups, messages, new classes and TSR edits while it ran and waited | None failed, and none took longer than 67 ms |
| Undo, after a made-up week in which one person had come back and another had added a document | Refused, because of the document. Without it, 2 to 4 seconds and every table as before |
| Import again after that | Worked |

The trial found one mistake, now corrected: the checks counted whole tables, so one sign-up in those ten seconds made the
import refuse. They count the imported rows only.

It doesn't show what PROD's own data and Supabase's limits would do. Steps 1 and 3 and section 8 are for that.

### Room

PROD is on the free plan: 500 MB of database, and a disk of 2 GB that doesn't grow. The import adds about 55 MB, and writes
about 105 MB to the database's log, which is on the same disk. Step 1 shows whether that fits.

### The files

- The SQL goes in `backend/database/migrations/prod/<YYYY-MM>/`, like the rest.
- **The data files never go in the repository, which is public,** and neither do the fixes that name people.
- The pictures are files, so they are outside the transaction. They are copied first, into a folder of their own, which can
  be deleted after an undo.
- `psql` connects directly or through the session pooler (port 5432). The transaction pooler (port 6543) won't do.

## 6. What the app needs first

Without these, something is wrong or in the way on the day after the import:

1. **Student counts.** The class list counts students with one read of every enrollment, and the database answers 1,000
   rows at most. With 4,834 old ones, a current class can show 0 students. (Tried on 2027-01-01 with the backend's test
   double: a class of 150 showed 0.)
2. **Search** reads projects the same way: 976 old ones, and today's.
3. **My Classes** has no order today. Active classes come first, the newest on top, then the 40 finished ones.
4. **A finished class asks for nothing.** The reminder to upload a roster, and Home's roster alerts, look at active classes
   only. Today they look at all of them.
5. **A placeholder can't be messaged.** They aren't among the people to message or in the search, and their page has no
   Message button.
6. **Analytics leaves the old classes out,** of its numbers and its list of classes. Otherwise 40 classes and about 3,600
   people arrive overnight in charts that are about this site's use.
7. **Sections,** for the three classes that were split.
8. **Bio and location,** which `profiles` doesn't have:
   - Bio has up to 500 characters, as on the old site, and location up to 100. They are edited in Settings → Profile and
     shown on the person's page, which only people who share a class can see.
   - Both are plain text. The old site read a bio as Markdown, and about 20 people used that.
   - A street address or a ZIP code isn't imported. Of the 12 locations with one, five keep their city and seven are left
     out.
   - **Only placeholders get them from the import,** because it changes no row that is there. Someone with an account here
     writes their own.

## 7. Approaches

1. **One transaction, with ids that say where a row came from (chosen).** It is all or nothing, and the undo needs no list.
2. **Ordinary ids, and a table that maps the old ones to them.** One more table to keep for good, and an undo that is only
   as good as the table.
3. **Supabase's admin API, account by account.** About 3,600 calls and no transaction, so a failure halfway leaves half an
   import.
4. **The dump as the undo.** It takes back what everyone did since.

## 8. To check before PROD

- **Done on DEV on 2027-01-02:** an account added by SQL gets its profile, the profile's email can be emptied, and both go
  together. It ran in a transaction that always rolls back, and nothing was left behind.
- Supabase's own list of users still opens with a placeholder in it.
- **Done on 2027-01-02:** 118 of the 170 pictures still load (18 MB).

## 9. Decided on 2027-01-02

1. **Analytics leaves the old classes out.** The page gets a refresh of its own later:
   [#588](https://github.com/grepthink2/grepthink2.0/issues/588).
2. **DEV first, then PROD before January 4,** proposed for Sunday the 3rd in the evening, once sections and section 6's
   changes are live.
3. **DEV has the real names and texts.** The import can also hide them (`hide=1`), for a database that others shouldn't read
   them in.

On DEV, on January 2: the import took 28 and 23 seconds with the questions and the copying of the files, and the undo in
between 8 seconds and left no row. No email and no notification went out.

## 10. Later

- What only the professor can fill in: the real TA of 199 teams that name a professor, and 13,443 TSRs that belong to no
  class, 5,735 of them from CMPS 183. They can be added in the same way, and so can the eight classes' teams if their
  workbooks turn up.
- A class with several instructors: [#577](https://github.com/grepthink2/grepthink2.0/issues/577). Until then a second
  professor comes in as a TA.

## 11. Amendment, 2027-01-02: what the final files changed

The trial of January 1 read the old data without the decisions made person by person. The files now apply them:

1. **Two people had both of their accounts on one team,** so 61 reviews exist twice. The one with the higher percentage and
   the longer text stays: teammates gave the unused account 0%.
2. **Someone who was on a team was a student of that class.** Eight people are listed as its TA, and wrote or received TSRs as
   a teammate. The old site kept one role a person and class, and it could change afterwards.
3. **Without a name, the UCSC username is the name:** 1,296 people never filled in theirs.
4. **Anyone's any old address finds their account here,** not only the main one. If one account here matches two old people,
   the import refuses and names them.
5. **A project's meeting TA is set only when that person is a TA of the class.** The 199 teams that name a professor have
   none.
6. Winter 2024's CSE 115B has three more students, who are only in the workbook.

## 12. Amendment, 2027-01-02: what section 6 also needed

Trying the app on DEV, with the old classes in it, added these:

1. **No Message button wherever a team is listed.** Section 6 named a person's page, the search and the people to message. The
   list of a team's members and the card on the TSR graph offered the button too. The API now says for each person whether
   the caller can message them (`can_message`).
2. **A browser that has never picked a class opens on an active one.** It took the first of the list, which could be a class
   from 2017.
3. **An old class can't be joined.** Its code, such as `OLD-2`, isn't a code the app accepts: those are eight letters and
   digits.
4. **Analytics on DEV** leaves the 40 classes out since its SQL ran there on January 2: 38 classes before the import, and 38
   now.
5. **People without an email go by their name** in Add/Drop Members and Edit Project, which made every name from an email
   and called them all "Unknown".
6. **A class marked finished early asks nobody to rotate its scrum master,** and the Assign page reads every ranked choice,
   also past 1,000.
