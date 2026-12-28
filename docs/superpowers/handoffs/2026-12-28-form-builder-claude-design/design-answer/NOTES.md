# Form builder: notes on the mockup round

Answer to the brief of 2026-12-28, with the maintainer's two decisions of the same day built in (below). **Open first:** `ui_kits/grepthink/form-builder.html` (clickable, with a demo bar), then `form-builder-gallery.html` (every state of brief §7). Sources are in `ui_kits/grepthink/form-builder/`, the stylesheet is `form-builder.css` here. This is a mockup: no component specs yet.

## The idea

The form is on a sheet, and everything that edits it is in the margin. At rest you read what the Review TA will read. Point at a block and its arrows, its menu and its frame arrive; open it and it is edited where it stands.

## Settled by the maintainer, 2026-12-28

1. **The five scores stay fixed for now.** Product, Team, Scrum and the two Overalls, with their note, are not blocks. They stand at the top of every review form, whatever it started from, folded, marked "Same in every class". They can be looked at and not edited. This replaces assumption 16 of the brief.
2. **"How you'll be reviewed" shows nothing until there is a "For the team" note.** Then it shows that question and its note. One switch, "Show to students", covers the whole form; notes are kept while it is off. We start it on, since the page is empty anyway. It is in the rail, and on the student preview. It acts at once on a published form, and on a draft when it is published.

## Decisions

1. **A Section is a sheet.** Its blocks are on it, so what it owns is visible. The move controls stand off the sheet and never indent the form.
2. **An open block ends in a sentence**: "**Review TA** gives a **Long answer**, **Once**." Each bold word is a menu. Kind, Asked and Answered by are one line, not three settings.
3. **Neighbours asked for each team member stand side by side**, as one table.
4. **Writing a note for the team is what shows a question to students.** There is no switch on each question, only the one for the form.
5. **The editor counts what it asks**: "Review TA, 33 answers" for Tidepool. The review is one hour long.
6. **A removed question leaves a line where it was**, with how many teams answered it and "Put it back".

## The ten questions (brief §10)

**1. In place, or a side panel?** In place holds, with 20 questions and all the settings. An open block is about 600px high, and only one is open. The panel is drawn at the end of the gallery: the question is written in one place and read in another, the guidelines get a 280px column, and on a phone the form is gone while you edit it.

**2. The outline?** A rail from 1100px, a "Sections" button below that. It jumps, says which Section is in view, and marks errors and edits. Sections do not reorder there, so there is one way to move things: their own arrows. "Fold all, to rearrange" turns the form into its list of Sections for that.

**3. Numbers side by side?** One table, a column for each block. Press a heading and its column is tinted and its block opens under the table, with the same arrows: up is left, down is right. A Number answered by two people is two columns that open the same block. Short answers join the table too. The fixed scores use the same table; the editor's own case is in the gallery, in the Sponsor section. "Add a column" adds a Number at the end.

**4. Asked and Answered by?** On the block. A new question copies its people from the one above. A Section can set them for all its questions at once, but that is an action and not a rule: inheritance would leave you asking where a value came from.

**5. The Markdown preview?** Below, live, and only once there is a mark to read. Plain text is its own preview.

**6. What students can read?** In the form, the blue "For the team" strip is all of it. The page is empty without one, and the form's switch turns all of it off. It is one press away ("See their page") and is the same form. Scores and guidelines cannot get there.

**7. From GrepThink: a block, or attached?** A block. It moves, and one report can serve several questions. But when a question's words match something GrepThink holds, the open block offers it: "GrepThink holds each team's test plan and report. Show it here."

**8. Keyboard entry and pasting an outline?** Paste an outline: yes. He has the worksheet as a document, and each line's reading can be changed before he starts. Enter closes a block, and Ctrl or ⌘ with Enter adds another of the same kind. The `/` menu: no. Nobody learns it for two forms a year.

**9. What in §2.2 is awkward?** See below.

**10. What else?** In this order:

- **The count of answers** (built). It is the one thing that tells him a form is too long before a TA finds out.
- **The offer of evidence** (built). A plain word match, no AI.
- **After the first reviews**, show on each question how many Review TAs left it empty. A question nobody answers should go.

## What we would change in §2.2

- **10, one flat list.** Good for the data. On screen it allows blocks before the first Section, which the sponsor check-in needs. We call that "the opening".
- **12, several people answering.** Clear for Numbers, muddy for words: a text column that three people each fill in looks like one.
- **14, two readers.** Guidelines and note sit close together. The strip and its line ("They never see your guidelines or the answers") carry the difference. Test this one with a professor.
- **15, one draft on top.** Holds. "Discard changes" drops everything; undoing one change is on the block.
- **16, scores as blocks.** Settled: they stay fixed. If that is opened again: the table can carry them, but he could then delete a score that grades depend on, "Set all" and the team average have no place in a block, and today's rule about clearing a row that has a note is one that blocks do not know.
- **17, limits.** 60 blocks is plenty: 115B's form is 36, without the scores.

## Kit additions

1. **Markdown field** (`.gt-markdown-field`): Textarea, four marks with their shortcuts, a link popover, the reading below.
2. **A mode of `MarkdownText` for the four marks only.** It renders all of GitHub's Markdown today. The mockup escapes the rest first (`fourMarks` in `model.js`), so `# title` shows as typed. An image still becomes a link.
3. **Evidence card** (`.gt-evidence`): of use on the review page too.
4. **MenuItem with a second line.** The seven kinds need one. The mockup lets the rows grow from feature CSS, which is the one place it leans on the kit's insides.
5. **Badge statuses** `form.draft`, `form.published`, `form.changed`.
6. **The block frame stays a feature pattern.** Only this editor needs it.

## Differences from the brief

- **The kit**: the bundle in the design system is from November and has no dark theme, so the pages load `kit-snapshot-c9ea120/`, built from beta with the Help Center merged, and not edited. After the next design-sync, point the two pages at the system's own files and delete it.
- **An assignment has no Publish here.** §5.10 leaves that to the assignment, so the button is "Set dates and publish" and goes there.
- **"2 questions added"** reads "2 blocks added", since a Section or a Text can be added too.
- **Moving a block** is not counted as a change. Order does not affect answers.
- **Invented for the mockup**: the names on Driftwood and Low Tide, and the contents of the retrospective, the proposal and the Fall 2026 form. The sample gives only their sizes.

## Unsure

- The margin controls are hidden until you point or tab. On a tablet with no pointer they always show. Would a professor find them on the first day?
- Tab passes several controls on each block, which is long at 36 blocks. The up and down arrow keys go from block to block, but nothing on the page says so.
- On a phone a block is moved from its open state, and a table's columns scroll sideways.
- Dragging does not scroll the page by itself beyond what the browser does.
- A burnup of 38 of 42 hours says little without its sprint's dates.

## Checked

In Chromium: every state of the gallery at 1280, 768 and 390px, light and dark (432 page loads): no errors, no sideways scroll, text contrast 4.9:1 or more, 44px targets on phones, no image, none of the four words. Then the acceptance walk as one script: start from the worksheet, add a Section and three blocks, reword, write all four marks by keyboard, move a block and a Section by keyboard, drag one across a Section, preview, publish, and edit after answers.

**Not checked**: Safari, Firefox, a screen reader, a real phone, React 19 (these pages run React 18). `field-sizing`, which grows the text boxes, is missing in older browsers; there they scroll.
