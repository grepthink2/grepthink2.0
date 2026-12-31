# The sidebar in groups that open, close, and show which are open while it is closed

**Date:** 2026-12-31 · **Status:** agreed with the maintainer on 2026-12-31 · **Branch:** `feat/sidebar-groups`

## 1. Why

The sidebar lists every page at once, under headings that do nothing. At 1280 × 800 it has 690px for the list. A TA's
is 768px tall, so Settings and Help Center are out of sight and nothing says so; an instructor's is 712px. Closed, it is a
column of up to 15 icons with short lines between them.

This puts the pages in groups a person opens and closes. The closed sidebar shows which are open.

## 2. The groups

```
STUDENT                  TA                       INSTRUCTOR
  Home                     Home                     Home
  Messages                 Messages                 Messages
                                                    Analytics
▾ Classes                ▾ Classes                ▾ Classes
    My Classes               My Classes               My Classes
    Join Class               Join Class               Create Class
                                                    Dashboard
▾ Team                   ▾ TA Duties              ▾ Teams
    My Project               TA Meetings              Projects
    Browse Projects          TSRs                     Roster
    Create Project           Final Reviews        ▾ Coursework
    Roster               ▾ Team                       Modules
▾ Coursework                 My Project               Final Reviews
    Assignments              Browse Projects          Tasks - External*
    TA Meetings              Create Project       ▾ TAs
    Tasks - External*        Roster                   TA Management
                         ▾ Coursework                 TA Meetings
                             Assignments
                             Tasks - External*
  Settings                 Settings                 Settings
  Help Center              Help Center              Help Center
```

\* only when the class has a task board link.

- **Students** lose the group "Class": Roster moves to Team, and TA Meetings to Coursework.
- **TAs:** "TA Review" becomes **TA Duties**, gains TA Meetings and comes first. A TA whose account can create classes
  also has Analytics, and Create Class in place of Join Class, as today. The page called TA Review keeps its title.
- **Instructors** have the groups they have today.
- No page, address or permission changes.

## 3. Decisions

**Agreed from the drawings of the three roles' sidebars:**

- An open group's icons stay in the closed sidebar, together on one translucent white panel. The current page is solid
  white. A closed group is one icon. Nothing moves when the sidebar opens.
- A session starts with only the group of the current page open. On Home that is none.
- Several groups can be open at once. Only a click on a group's title opens or closes it.
- A session is the browser tab's: it survives a reload and a change of class, and ends when the tab closes or the person
  signs out.
- Search or a link can lead to a page in a closed group. The group stays closed, and its icon turns solid white.
- Home, Messages, Analytics, Dashboard, Settings and Help Center are in no group. The phone's drawer has the same groups.

**Proposed in this spec, and confirmed by the maintainer:**

- **P1. With no class selected, Classes starts open too.** Otherwise a new student lands on Home with Join Class put away.
- **P2. A group's title looks like its pages, in semibold:** 13px, Title Case, an icon before it and a chevron after it.
  Today's 10px capitals read as labels, not as something to press.
- **P3. Icons:** Classes `LibraryBig`, Team and Teams `Handshake`, Coursework `NotebookPen`, TAs and TA Duties `IdCard`. No
  page has any of them.
- **P4. The panel shows only while the sidebar is closed.** White labels on it would be 3.6:1 in light, under the 4.5:1
  text needs. Open, the titles and chevrons say what is open.
- **P5. In dark, the current page keeps the tile it has today,** the page's own dark ground, not white.
- **P6. The first download grows,** by four icons and the code that keeps the groups: under 1%, with a limit in 4.6. The
  rule is that it must not, and the sidebar cannot load later.

**Ways not taken:**

- *Only group icons in the closed sidebar, the open ones highlighted.* Shorter, but every page would need the sidebar to
  open first, and the rows would move under the pointer as it does.
- *Every page's icon as today, a highlight behind the open groups.* Closing a group would then put nothing away.
- *Keeping the groups in `localStorage` or the profile.* They would outlive the session, which is not what was asked.

## 4. Behaviour

### 4.1 Open (on hover, by keyboard, on touch, in the phone's drawer)

- A group's title is a 40px row like a page's, with its icon in the same column. Its chevron points right while the group
  is closed and down while it is open. The labels of its pages are 8px further in; their icons are not.
- The whole row opens or closes the group. It goes nowhere, leaves the phone's drawer open, and does not let go of a
  sidebar that the keyboard holds open.
- A closed group that holds the current page has that page's tile on its title.
- Groups are 8px apart. Settings and Help Center stay at the foot while there is room, and 8px under the last group when
  there is none.

### 4.2 Closed (64px, with a mouse)

- **An open group** has one panel behind its icon and its pages' icons: 44px wide (10px from each edge), 2px past its
  first and last row, `--gt-radius-md`. Its colour is a new token, `--gt-sidebar-group`: white at 18% in light, 12% in dark.
- **The current page** has the solid tile it has today, inside the panel.
- **A closed group** is its icon alone, on that solid tile when it holds the current page.
- One hairline separates the account's pages from the class's, for every role. The other lines go.
- Every row is as tall as when the sidebar is open, so nothing moves. The panel fades as the labels fade in.

### 4.3 What is open, and for how long

- **The start is decided once,** when the person's role in the class is known: the current page's group, or Classes with
  no class selected. Until then the sidebar shows what the start would be. A click before that decides it.
- **It is kept for the tab and the person** in `sessionStorage`, "none open" included. Another person's, or one that
  cannot be read, counts as nothing kept. A tab the browser duplicates or reopens starts from its copy.
- **Signing out forgets it,** in every tab, as does a session the server ends.
- **A group is the same one in every role:** Team and Teams are one. A group that your role in this class does not have
  stays as you left it, for when it is back.
- If the browser blocks storage, the groups last until the page reloads.

### 4.4 Motion, keyboard, assistive technology

- A group folds with the kit's `Fold`: 240ms to open and 160ms to close, and under reduced motion a fade alone.
- A group opened near the foot of a short window is scrolled into view, just far enough, once it has its height.
- Each title is a heading with a button that says whether the group is open (`aria-expanded`). A closed group's pages are
  not in the page, so not in the tab order either. A closed group with the current page is `aria-current="true"`.

### 4.5 How tall it is

| | Today | Start of a session | Everything open |
| --- | --- | --- | --- |
| TA, on TSRs | 768px | 496px | 816px |
| Instructor, on Projects | 712px | 544px | 784px |

Computed from the rows above, for the classes measured today. Past 690px the list scrolls, as it does now.

### 4.6 The first download

The sidebar is on screen from the first paint, so its code cannot wait. Today the files `index.html` loads are 715,617
bytes of JS and 119,583 of CSS (217,601 and 23,665 gzipped). The change may add at most 5,000 bytes of JS and 500 of CSS
(2,000 and 200 gzipped). `Fold` is there already.

### 4.7 Help Center and documents

- The six guides with a picture of the sidebar are redrawn: the group the step is about is open, and the others are closed.
- Their sentences say where the page is, which is true whether the group is open or not:
  "Open **TSRs**, under **TA Duties** in the sidebar." A sentence that said to press the group first would have some
  readers close it.
- `docs/agents/frontend.md`, `AGENTS.md` and the brand book (`frontend/design-system/README.md`) describe the groups.

## 5. Checks

- Tests for each rule in section 4, and the contrast of a white icon on the panel (at least 3:1) in both themes.
- In Chromium as a student, a TA and an instructor: closed, open, a group opened and closed, the current page in a closed
  group, a reload, a change of class, signing out, search to a page in a closed group. In light and dark, at 1280 × 800
  and 1280 × 600, on a 390px phone, with the keyboard alone and under reduced motion. A look in Firefox and WebKit.
- The six guides at desktop width and at 375px, light and dark.
- The first download against 4.6.

## 6. Not in this

Renaming the TA Review page; reordering or pinning; remembering the groups on another device; "close all"; publishing the
Design System artifact; the release note, which is written with the release.
