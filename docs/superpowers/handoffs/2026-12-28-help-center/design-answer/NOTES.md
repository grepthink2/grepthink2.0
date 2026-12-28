# Notes on the Help Center round

## The ten questions

**1. What makes a scene read as a picture?** Four things together. The colour is gone from all of it but one control. It stands on a sunken stage and runs off the edge. Its caption is underneath, where a picture's goes. And nothing in it answers the pointer. The first does most of the work, and it works the same in both themes.

**2. Ring, tag, or both?** Both, and the veil. What each could be mistaken for, and why it is not:

| State | Its mark | The spotlight |
| --- | --- | --- |
| Focus | blue, against the control | ink, standing 4px off it, with a tag |
| Error | red, on the border | no red, border untouched |
| Selected | green outline or soft green fill | ink, and outside |
| Unread, "new" | a small dot or count | a ring round the whole control, with a verb |

It does not depend on colour: the ring and its word are there in greyscale.

**3. The container?** Drawer. A Modal hides the list and looks like the dialogs that several scenes draw, so a dialog would sit in a dialog. In place, the page jumps on every open. A page of its own loses your spot. The Drawer keeps the list, gives focus back and is full width on a phone.

**4. Next and "Take me there"?** They do not share the foot. One is about the guide and lives in the foot; the other is about the place and stands under its picture, with an arrow and its own line. Only one of them is ever filled. On the last step it is "Take me there".

**5. Step position?** Short marks and "2 of 4". The Stepper names its steps, and these have no names. Dots alone make you count.

**6. Does Start here earn its place?** Yes: it is the only part of the page that says what comes first. It survives a change, because it is three ids in the data. It should go for a role that has no order, and the page still stands without it.

**7. "3 steps" on a card?** Left out. Every guide is two to four, so the number never helps you choose.

**8. Keeping a scene honest?** Each scene names its file (`from`) and the words that must still be in it (`says`); `scene-check.mjs` reads both. See SCENES.md. It passes against beta today.

**9. What in §2 is awkward?**

- **A TA is a little short-changed.** Their sidebar has My Project and Browse Projects, and no guide of theirs covers either. We would add the ones they meet to the TA set as its own, the way Messages is shared. The rule stands and nobody learns of other sets.
- **Someone who is a TA in one class and a student in another** sees the page change with the class selector, with no reason given. The label "TA · CSE 115A" is there for that.
- **"Message someone"** says "a classmate, your TA or your instructor" to instructors and TAs too. It needs a line per role.
- **With no class**, "Find a team" and "Submit a TSR" are offered before there is a class to do them in. "Join your class" is first, which softens it.

**10. Further than the brief?** Put the scene where the question is. The empty state of Assignments, or of TA Meetings, could show the one scene that starts it, with "Take me there" pressed already. Most people would then never need this page.

## Where the app differs from the brief

We drew the app.

- **There is no "Total" line** in the TSR form. It shows "10% remaining to allocate" until the sum is 100. So the scene is the moment before: the last slider at 10%, with 10% left. The brief's values are the end state.
- **The TSR graph is not a pie.** It is two columns of names joined by curves. Drawn small, with chart tokens.
- **Term is four buttons**, Fall to Summer, with no year.
- **Project cards say "3/4 members"**, not "1 of 4 open". Worked out from the sample's seats.
- **The TSR form's boxes** are headed "Went well" and "To improve", with a question under each. We left the questions out.
- **The table's year** is left out of the due dates, and the date and status go on a phone.

## Kit requests

1. **Scene and Spotlight as kit components.** They are of use outside this page.
2. **Card: a header without its line** (`divided={false}`). The guide card is all header, so the line is made transparent through the border token, on the card only.
3. **Card: `padded={false}` with `bordered`** still pads an empty body by 24px. The guide card hides the empty body. Looks like a small bug: the bordered rule is the more specific of the two, so it wins over the flush one.
4. **Card: a pressed state.** We used the Button's half pixel.
5. Several controls that scenes show are not in the kit: sidebar rows, the class code tag, the meeting card, the template buttons. The scenes use parts or the nearest kit Button. Each that joins the kit makes a scene more exact.

## What was checked

In Chromium: every written guide and step for student, TA and instructor, and the page alone for all six readers, at 1280, 768, 375 and 320px, light and dark. 304 page loads, 3,166 checks, all passing at the end: no errors, no sideways scroll, one role's guides only, one ring per scene and inside its frame, no tag over words, frame size constant, text contrast 4.9:1 or more including under the veil, 44px targets on phones, the keyboard, focus and reduced motion.

**Not checked**: Safari and Firefox, a real screen reader, a real phone, React 19 (these pages run React 18), and the page inside the app. In Safari, look at the veil first.

## About the design project

- The kit published in the design system is older than this round needs (`b7cc4128`, 2026-11-24), so these pages load `kit-snapshot-4f9f89e/`, built by `npm run design:build` and not edited. After the next sync, point them at the system's own files and delete the snapshot.
- The system's `README.md`, `tokens.*` and `components/**` are untouched.

## Questions for the port

1. May the page call the sidebar's Join Class and Create Class dialogs, or should they get an address?
2. Is the guide's address a path (`/app/help-center/submit-tsr`) or a query? We assumed a path, so that a TA can send the link.
3. Who writes the other 15 guides, and does the page wait for them?
