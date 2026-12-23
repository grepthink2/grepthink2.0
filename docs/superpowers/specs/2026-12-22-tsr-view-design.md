# TSRs by team: one viewer, with shared text

**Date:** 2026-12-22 · **Status:** approved by the maintainer on 2026-12-22, to build in one pull request

## 1. Why

Staff read TSRs in a table, one TSR at a time and one row per answer. Two things are hard there:

- **Following a team.** A team's four TSRs are four pages, and each one starts at the class's first team.
- **Seeing repeated text.** Answers that repeat each other look like independent opinions. In one class,
  hundreds of pairs of answers about the same person share at least 75% of their text. Finding them means
  reading every row against every other.

So staff get one viewer. They pick a team and see its TSRs on one page: as a graph of who wrote about whom,
with shared text marked, or as the raw responses.

## 2. What

### Goals

- One viewer for instructors and TAs: a team's TSRs together, or one TSR.
- Which answers share text, who wrote them and about whom, with the texts one click away.
- A way to find it: filters for shared and reworded text, and for the teams that have any.
- Close calls can be read by Clef 2 on Cloudflare Workers AI, with names removed. That check starts switched
  off, and the page is complete without it.

### Non-goals

- Anything students can see. The TSR form and the students' pages don't change.
- A verdict. The page says what texts share, never who wrote one first, or why.
- Comparing across teams, or across TSRs.
- Storing labels or a model's answers: no table, no migration, no nightly job.
- Averages, a summary grid, or an export.
- New names for the two stored answers. The API keeps `positive_feedback` and `constructive_feedback` here;
  renaming them is a change of its own, after this one.

## 3. Where it is

| Way in | Shows | For |
|---|---|---|
| **Modules**, second tab "TSRs by team" | every TSR of one team | the class's instructor |
| A TSR's title in Modules, and every link that exists today (`/app/modules/tsr/:assignmentId`) | that TSR | the class's instructor |
| **TA Review** (`/app/ta-review` and `/app/ta-review/:assignmentId`) | the TA's own teams: every TSR, or one | class TAs |

- Modules has two tabs, "Assignments" (today's page, unchanged) and "TSRs by team" (full width). Opening one TSR
  shows the second tab, with the breadcrumb "Modules > TSR 3".
- Addresses: `/app/modules?tab=teams&team=<id>` and `/app/modules/tsr/:assignmentId?team=<id>`, and the TA's two with
  `?team=<id>`, so a reload or a shared link comes back to the same team. A `team` the reader can't see here is ignored
  and dropped. Without one the page starts at the first team by name, or, with one TSR shown, the first that answered it.
- Choosing a team replaces the address; choosing a TSR or a tab adds one. So Back goes to the last page, not through
  every team.
- Both Modules addresses are one page. Going from all TSRs to one and back keeps the team, the view, the filters,
  the chosen questions, what is open and what was loaded.
- The TA page has no tabs. Each open TSR starts with today's deadline line and, for a TA who may use it, the
  "Accept late submissions…" button. For that TA the TSR menu also lists, after the others, the published TSRs
  that haven't opened ("Opens Dec 27"), so a late window can still be set before a TSR opens. A TA who may accept
  late submissions but has no teams keeps the page as it is today: the TSR select, the deadline line, the button
  and the hint.

## 4. The page

### Controls, in one card

| Control | What it does |
|---|---|
| **Team** | A searchable menu. Each line: "5 submitted · 12 shared" for one TSR, "5 members · 12 shared" for all of them; the second half only when there is some. A chip in the menu, "With shared text", lists only those teams, and the label then reads "Team · with shared text". Beside it "Previous team" and "Next team", which skip teams that aren't listed and are disabled at the ends |
| **TSR** | "All TSRs" ("4 so far"), then each TSR, newest first: "Due Nov 13 · 4 shared" |
| **View** | "Graph" (first) or "Raw responses" |
| **Member** | Raw responses only: "All members" or one person. Picking one opens every TSR |

Under the card: the team's name, and "Open all" or "Close all" when all TSRs are shown. With a member picked the
title is "What teammates said about Ana Ruiz" or "What Ana Ruiz said about teammates", with a switch "About Ana" /
"From Ana".

### Filters

Three chips that are also the key to the graph's lines: **Shared text**, **Reworded**, **Own words or too short**.
Each has its line's look and a count, both questions together, for the TSRs on the page. Beside them, in Graph: a
ring for "Self-review", and "Thicker line = higher contribution".

Pressing chips narrows the graphs, their Shared text sections and the raw responses, and "Shared text" and
"Reworded" open the TSRs that have some. A TSR with nothing left says so: "No shared text in this TSR.", "No
reworded text in this TSR.", "No shared or reworded text in this TSR." or "Nothing matches in this TSR."

### One section per TSR, newest first

- The header says the title, "Due Nov 13", "4 of 5 submitted", "1 late", "Missing: Eli Tanaka" (two names, then
  "and 2 more"; nothing when nobody submitted) and, in amber with a triangle, "4 shared answers".
- With all TSRs shown, a section opens and closes from its header. The newest one the team answered starts open,
  and what is open stays open from team to team. The open header sticks under the app's; closing it from there
  leaves it in view. With one TSR shown its section is always open.
- People are everyone who gave or got an answer in that TSR, and those who should have submitted and didn't. So
  someone who joined late or left is where they belong.
- Nobody submitted: "No submissions for this team yet." A class without teams: "No projects in this class yet." No TSR
  has opened: "No TSR has opened yet." The menu's "With shared text" finds none: "No team has shared text."

### Raw responses

Today's table, with its late and scrum master badges and the scrum master's answers. With a filter pressed, a
matching answer has a note under it: "Shared with Ben and Dee", "Same text about Cai and Dee", "Reworded, close to
Ana's answer" or "Reworded, close to their own answer about Cai". Without one there are no notes: raw stays raw.

## 5. The graph

People who gave feedback on the left, the same people as receivers on the right, one line per answer. Under it, a
switch per TSR: "Went well 10 shared" / "To improve 6 shared". Each TSR keeps its own choice.

**Lines**
- *Thickness* is the contribution against an equal share: `3 × (percent × answers given ÷ 100)^1.25`, between 1 and
  9 px.
- *Shared* is solid in its group's colour, *reworded* dashed in the receiver's, the rest grey. A self-review has a
  ring at its start.
- *A group's colour* is its receiver's, from the first five colours of the TSR form's Contributions step. A group
  about several people takes one that no receiver and no other group has. In a team of more than five the colours
  repeat, and a second group with the same one takes a free colour.
- Rows close up from 4 people to 8 at one height; past 8 the graph gets taller.

**Names** are first names, with an initial where two people share one, under "Gives feedback" and "Receives feedback"
("Gives" and "Receives" on a phone). Under each: "3 of 4 shared". Someone with no answers on a side has an outline for a
pill. On the left it says "Didn't submit" when the TSR was due from them, and "No TSR" when it wasn't, because they joined
after the deadline or left. On the right it says "No feedback". On a phone the counts go, "Didn't submit" becomes "No
TSR", and the lines get their room.

**Pointing at a line** lights its group and shows a tooltip beside the pointer: "Ana Ruiz about Eli Tanaka", **25%**
contribution, the question, the text (up to six lines) and how it relates to the others. The nearest line within 12
px answers; with someone picked, their lines come before the faded ones that cross them. Keyboard focus and a tap
show the same tooltip; a tap elsewhere closes it.

**Selecting a line or a person** keeps them lit and fills the section beside the graph. A selected person has a soft
tint in their pill's own colour. Selecting again, "Clear selection" or Esc lets go. A new team or question clears
it, and so does a filter that hides the line.

**The contact card is for pointing only.** It is the row Project details shows for a member: name, role, email,
GitHub, LinkedIn, Message.
- A mouse resting on a name or its pill for 150 ms opens it. It stays while the pointer is on the name or the card,
  and closes 300 ms after it leaves.
- Pressing the name selects or deselects the person and puts the card away at once, also one that was about to
  open. It never stays because of a press. It comes back when the pointer leaves the name and returns.
- Esc closes the card first, and the selection next.
- Touch and keyboard focus never open it. There the name in the section's heading links to the person's page.
- Its data comes with the team, not on hover. Someone who left the team has no card, and if that read fails there
  is no card and no error.

## 6. The Shared text section

Beside the graph, or under it where there is less than 900 px. When it reports something it is a warning, amber
with a triangle; otherwise it is neutral.

| Selected | It shows |
|---|---|
| nothing | "10 answers use mostly the same words, and 1 is reworded. Select a line or a person to read the full text." Then each group, largest first: who shares text about whom, three lines of it, how closely it matches, and "Compare the 4 texts" |
| nothing, and nothing is shared | "No shared text for this question." |
| a line | every text of its group in full, the selected one first |
| a person | "Feedback about Dee Marsh", "5 answers, 3 with shared text", and each answer in full, marked "Shared text" or "Reworded" where it is. Without answers: "Didn't submit this TSR.", "This TSR wasn't due from them." or "Nobody wrote about them in this TSR." |

**One number for each entry**, at its right edge, and never the same one twice:
- "88–100% match" is a group's lowest and highest; "90% match" is a reworded answer's. Shared counts what is the same of
  both texts, reworded what is held of the shorter one.
- "93% sure" takes its place where Clef 2 added the label, and it never says 100%.
- With an entry picked the list drops it, because the line under the heading says it: "Shares its text with 3 other
  answers, closest match 100%", "90% of the shorter text matches Ana Ruiz's answer", or "Clef 2 is 93% sure this says the
  same as Ana Ruiz's answer". The percentage beside a name there is that answer's contribution, as in the graph.

An ⓘ explains the labels, in the section and beside the filters in Raw responses:

> Shared text means two answers use mostly the same words. Reworded means one says the same thing in other words.
> Neither shows who wrote it first, or why. A match is how much is the same: of both texts when shared, of the shorter
> one when reworded.
>
> GrepThink compares the words. *(with the check on:)* Clef 2, an AI model on Cloudflare, reads the close calls with
> names removed. It can only add "reworded", and then the percentage is how sure it is. When it isn't available, the
> words alone decide.

With the check on, "Powered by Cloudflare Clef 2" stands beside the ⓘ and opens the
[model's specs](https://developers.cloudflare.com/workers-ai/models/clef-2/) in a new tab. With it off the line isn't
there: it would not be true.

The page never says "copied", "duplicate", "plagiarized" or "cheating".

## 7. Labels

The browser does the comparing, for one team, one TSR and one question at a time. It compares two people's answers
about the same teammate, self-reviews included, and one person's answers about different teammates. For the second
kind only "shared" counts: a sentence reused with a few words changed is a habit.

For each answer:
1. Lower-case it. Drop links, emails, commit hashes, and the first and last names of the TSR's people.
2. Split it into words, keeping ids and versions whole (`us-12`, `1.4.2`).
3. Fewer than 25 letters and digits in total: *too short*, and it is compared with nothing.
4. The meaningful words are the rest without a fixed list of common words, each cut to its stem.

For each pair, with "in the same order" meaning the longest common subsequence:

| Measure | Is |
|---|---|
| overlap | 2 × words in the same order ÷ the two answers' word count |
| matched | meaningful words in the same order |
| held | matched ÷ the shorter answer's meaningful words |

- **Shared:** overlap of 75% or more.
- **Reworded:** not shared, matched 6 or more, and held 55% or more.
- **Own words:** anything else.

An answer takes the strongest label among its pairs, and the highest percentage within it. Answers joined by shared
pairs are one group, through any chain of them. A reworded answer lights with its best match's group but isn't in it.

*Reworded* means one answer says the same thing as the other in different words, whoever wrote it first (the
maintainer's reading, 2026-12-23).

These rules were measured on 204 close calls read by hand (§13). They almost never mark own words as reworded, and miss
some to most of what is, depending on how strictly the pairs are read. The 55% was chosen on those same pairs. Among 40,000 pairs from
different teams none reached "shared". Change them only with a new measurement.

## 8. The check on close calls

A close call is a pair about the same teammate that the words leave as own words, with matched 4 or more and held 30%
or more. With the check on, Clef 2 can add "reworded" to it, when it is at least 70% sure. It only adds: every label,
match and percentage the words gave stays, and it never makes a pair "shared". So a pair the words already settle is
never sent. An answer it adds takes the pair it is surest of.

`POST /api/assignments/{assignment_id}/tsr-text-checks`

```json
{"question": "went_well", "pairs": [{"a": "<tsr id>", "b": "<tsr id>"}]}
```
```json
{"checks": [{"a": "<tsr id>", "b": "<tsr id>", "same_text": 0.93}]}
```

- **Off until its 70% is confirmed on new pairs (§13).** It runs only with `TSR_TEXT_CHECKS=1`, a key, and
  Cloudflare's address in `AI_BASE_URL`: the account and key the scrum board's drafts use. Off, it answers
  `{"checks": []}`.
- **Who:** exactly who may read those answers in the overview (§9).
- **Which pairs:** both answers belong to this assignment and to one team the caller may read, and are about the same
  person. If any pair fails that, the whole request is a 404 "These answers can't be compared", and nothing is sent.
  All of it is checked before the first call to Cloudflare.
- **What leaves the server:** the two texts of a pair and the question. Links, emails, handles and commit hashes are
  replaced, and so is every name on the team: "Person A", "Person B", the same letter for the same person in both
  texts. No id, percentage, team or class name.
- **Nothing is kept.** No answer is stored; logs carry counts, timings and status codes, never a text.
- **Limits:** 1 to 40 pairs a request, 30 requests a minute per signed-in user, at most 8 calls at a time and 4
  seconds for all of them. A pair Clef 2 didn't answer is left out.
- **Without an answer the words decide.** Switched off, a timeout, an error, the day's free allowance used up: each
  leaves the label from §7, and the page shows no error.

One call per pair:

```
POST https://api.cloudflare.com/client/v4/accounts/<account>/ai/run/@cf/cloudflare/clef-2
{"model": "clef-2", "state": "<the question, then Text A and Text B>",
 "questions": {"same_text": {"type": "noul", "instructions": "<below>"}}}
```

> Do both texts come from one piece of writing? Answer yes if one is the other copied, shortened, extended or
> reworded, or if both follow the same source, such as one list of tasks turned into sentences. Answer no if two
> people describe the same work, or give the same common advice, each in their own words.

`same_text` is the model's probability of yes: 70% or more adds "reworded". The question is narrower than §7's meaning of
reworded: it says no to two people describing the same work. It is the one that was measured, so it stays until a new
measurement.

**When the page asks.** Only when the reads in §9 say `text_checks: true`, only for what is on screen, and only when
there is a close call: in Graph each open TSR's chosen question; in Raw responses each open TSR's two questions once a
filter is pressed. With more than 40 it asks about the 40 with the highest held. It keeps the answers while the page
is open. A graph waits for them 1.5 seconds at most; a later answer changes labels in place and replays nothing.

## 9. What the page reads

One team's part of one TSR is the same wherever it comes from: the TSR, the team's scrum master at that time, its
answers, and who is missing. Two routes give it, and one shared helper builds it for both.

| Route | Gives |
|---|---|
| `GET /api/assignments/{id}/tsr-overview` (today's) | one TSR, every team the caller may read. Adds `text_checks` |
| `GET /api/projects/{project_id}/tsrs` (new) | one team, every TSR |

```json
{
  "tsrs": [{
    "assignment": {"id": "…", "Title": "TSR 3", "open_date": "…", "close_date": "…", "due_at": "…",
                   "accept_until": null, "status": "publish", "class_id": "…", "assignment_type": "tsr"},
    "scrum_master_id": "…",
    "entries": ["as in the overview"],
    "non_submitters": [{"id": "…", "name": "…"}]
  }],
  "text_checks": false
}
```

- **Who:** the class's instructor for every team; a class TA for the teams they are the meeting TA of. Everyone else is
  refused with 403, team members included. An unknown project is a 404.
- **Which TSRs:** the class's published TSRs that have opened, by the school's calendar, and any other the team has
  answers for. Newest due date first.
- About 5 round trips in 3 waves, pinned by a test.

The page asks for as little as it can:
- **All TSRs:** the team's own route. **One TSR:** the overview, then the team's own route in the background for the
  TSR menu.
- **Shared counts for every team over all TSRs** take every TSR's overview. The page reads them once, three at a time,
  when the Team menu is first opened there or "With shared text" is pressed. Until they are all in, the menu says
  "Comparing answers…", and the teams are listed without counts. If one fails: "Some teams couldn't be compared.",
  with "Try again".
- The team list is the class's projects; the contact card uses the project's member list. Both routes exist.

A failed read shows the server's message with "Try again", and leaves the rest of the page usable.

## 10. Keyboard, screen readers, motion

- Every line is a button named in full: "Ben Okafor about Ana Ruiz, 25%, shared text" (or "reworded", "own words", "too
  short to compare"; a self-review is "Ben Okafor's self-review, …"). So is every person: "Dee Marsh, receives, 3 of 5
  shared", "Eli Tanaka, gives, didn't submit", "Gus Farrow, gives, no TSR", "Omar Fayed, receives, no feedback". The
  contact card is a dialog, "Contact Dee Marsh". The tab order is the reading order, and focus lights what pointing
  lights.
- No label rests on colour: reworded is dashed, and names, tooltips and the section say it in words.
- The section's heading and count are a polite live region. Its texts are read on request, not all at once.
- Every colour is a token. Lines and rings pass 3:1 against the card and text 4.5:1, light and dark.
- **Drawing in.** On the first view each line draws from giver to receiver, highest shared percentage first: 400 ms
  each, line *i* waiting `2 × 60 × (1 − ½^i)` ms, with the motion guidelines' `--gt-dur-slow`, `--gt-ease-glide` and
  `--gt-stagger-base`. It plays once per visit: not for a new team, question, filter, TSR or size, nor on the way
  back from Raw responses. With reduced motion everything is there at once.
- Nothing scrolls sideways at 390 px except the raw table inside its own card, as today.

## 11. Acceptance criteria

1. **Ways in.** §3 holds for an instructor and a TA: tabs, addresses, reload, back, a class switch, a `team` that isn't
   in the class, today's links from Home, the dashboard, an assignment's page, search and the sidebar, and a TA without
   teams.
2. **The page.** Controls, title, filters, sections and raw responses are as §4 says, word for word where it gives
   words. The late and scrum master badges behave as they do today.
3. **The graph** is as §5 says, for teams of 4, 5 and 8: lines, colours, names, tooltip, selection.
4. **The contact card** follows every rule in §5. Tests cover resting, leaving, moving onto the card, a press before and
   after it opened, returning, Esc, touch, focus, and someone without a card.
5. **The Shared text section and the ⓘ** are as §6 says, with the check on and off.
6. **Labels.** For made-up teams with known answers, every label, percentage, group and match is the expected one.
7. **The new route** gives a team's part exactly as the overview does, to exactly the same people. Tests cover the
   instructor, the team's TA, another team's TA, a member, an outsider, an unknown project, a TSR that hasn't opened, a
   draft, a late joiner and someone who left.
8. **Reads** happen as §9 says: no other team's answers are asked for until the Team menu needs them, and no address is
   read twice while the page is open, except by "Try again".
9. **The check** refuses, limits, masks and stays off as §8 says. A test proves for every refusal that nothing was sent,
   and one reads what would be sent and finds no name, email, link, handle, id or percentage from its data.
10. **Without Clef 2** (off, no key, a timeout, a 429, a 500) the page shows §7's labels and no error. With it, only close
    calls change, and no "shared" pair ever does.
11. **Everyone's use:** all of it works from the keyboard, at 390 px, in both themes and with reduced motion, as §10 says.
12. **Students get none of this:** no route, field or text of it reaches a student.
13. **No text** on the page or in the code calls an answer copied, duplicated, plagiarized or cheated.
14. The two new routes have their client methods and catalog entries. `.env.example` and `DEPLOY.md` describe
    `TSR_TEXT_CHECKS`. `docs/agents/backend.md` says what may leave the server, and `docs/agents/frontend.md` where the
    comparing happens.

## 12. Decisions

The maintainer's, on 2026-12-22:
- One view that every page reuses. Self-reviews count. No summary grid. TAs get it now.
- "Graph" and "Raw responses", Graph first. The question switch sits under each graph.
- A soft highlight on the person picked, and the contact card on hover only.
- The percentage and the text in a tooltip on each line.
- Filters that find repeated text.
- The section is a warning, says it is powered by Clef 2, and links to the model's specs.
- Clef 2, and no other model.
- "x of y shared" is left out on phones.

Made while designing:
- **Two routes instead of one that returns a whole class.** A class of 22 teams with 8 TSRs could pass the host's 4.5 MB
  limit for an answer, and the comparing would have to live in two languages.
- **The check is part of this change**, because "Powered by Cloudflare Clef 2" has to be true. It ships switched off.
- **The browser compares.** It already receives every answer the reader may see.
- **Clef 2 is asked only about what is on screen**, so walking through a class can't use up the day's allowance unseen.

## 13. Before the check is switched on

Merging and deploying this sends no student text anywhere. Two things come before `TSR_TEXT_CHECKS=1`. **The first is
still open, so it stays off**:

1. **A measurement on new pairs.** Clef 2 read 204 close calls once, on 2026-12-23, with names removed and the
   maintainer's yes. The bar, set before: more right than the words alone, and at most 2 wrongly marked reworded. It
   failed in its first role, where it decided every close call from 50%: 186 right against 183, and 14 wrongly marked.
   The maintainer then judged six of those 14 to be reworded, which gave §7 its meaning, and all 204 were read again
   by it. Right, wrongly marked and missed, by how the pairs are read:

   | Who decides | First reading | First reading, those six changed | Second reading of all |
   |---|---|---|---|
   | The words alone (§7) | 183, 1, 20 | 179, 0, 25 | 113, 0, 91 |
   | Clef 2 on every close call, from 50% | 186, 14, 4 | 192, 8, 4 | 138, 2, 64 |
   | **Built:** Clef 2 only adds, from 70% (§8) | 194, 6, 4 | 196, 2, 6 | 134, 0, 70 |

   The built role meets the bar in the last two columns and not in the first. That isn't proof. The 70% was picked on
   these same pairs, one reader read them, 14 of the texts were read cut short the second time, and the second reading
   leaves only 21 pairs of own words to be wrong about. So the maintainer labels about 30 new pairs without seeing a
   score, and it goes on only if it meets the same bar there, with the 70% unchanged.
2. **The university's position** on sending student feedback, without names, to Cloudflare. Settled: the maintainer said
   yes on 2026-12-23.

## 14. Risks

- **Reworded isn't proof.** Two people can describe one task alike. The wording and the texts side by side leave the
  judgement to staff.
- **Some names can stay in.** Masking knows the names on the team's profiles. A nickname, a username without its `@`, or
  someone outside the team is sent as written.
- **The free allowance is shared** with the scrum board's drafts. When it runs out the words decide here, and drafts fail
  until the next day, as they do now.
