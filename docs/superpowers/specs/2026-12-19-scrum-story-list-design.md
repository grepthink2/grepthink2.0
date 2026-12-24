# Scrum Board Story List — Design Spec

**Date:** 2026-12-19
**Base:** `origin/beta` (`3810a3a2`). Code references are to that commit.
**Status:** Draft for the maintainer's review.
**Series:** second of three board changes, after `2026-12-19-scrum-hours-progress-design.md`. The
board setup wizard with custom columns is the third.

## The ask

The maintainer, 2026-12-19: "The move up/down button next to each story card doesn't look/feel right -
I want a list of stories instead (change from card to rows …) where selecting a row toggles the view
of the board for its associated tasks. There would be an up/down button on the left side of this row
that moves the stories accordingly upon click, and I'd also want the story rows to be draggable to
move it in the list."

And: "ask the design system if it needs to be built separately there." It does not. Since 2026-11-23
the design system is built from the code (`npm run design:build`), and it holds the shared kit only. A
story row is a scrum feature component, like `StoryCard` and `BacklogRow` today.

## What exists today

- Stories carry a saved `rank`; `PUT /api/projects/{project_id}/scrum/stories/order` takes one list's
  ids in their new order (a sprint's, or the backlog's) and refuses with 409 when the list changed
  underneath. `useScrumBoard.reorderStories` calls it and redraws at once.
- `StoryOrderButtons` (Move up, Move down) sit beside each `StoryCard` in the sprint view and at the
  start of each `BacklogRow` in the backlog view. The page keeps focus on the moved story and
  announces "US-3 moved to 2 of 5" in a live region.
- The sprint view lays the cards out in `.scrum-board__stories`, above the columns. A card is a button
  that toggles the board's story filter; a corner control opens the story.
- Task cards drag between columns with hand-rolled HTML5 drag and drop (`ScrumBoard.tsx`,
  `useGlobalDragEnd`). There is no drag library in the project.

## Goals, non-goals, anti-goals

**Goals.** Stories read as a prioritised list, top first. Reordering is one drag, or one click per
step. Selecting a row filters the board to that story's tasks.

**Non-goals.** Any API or schema change. Dragging a story between the sprint and the backlog ("Move to
sprint" stays). Reordering by touch. A drag library. Changing the landing page's scrum spotlight.

**Anti-goals.** A list so tall that the columns leave the screen. A drag that fires when the user
meant to click the row. Losing the keyboard path.

## Approaches

| | Approach | Trade-off |
| --- | --- | --- |
| 1 | **One `StoryRow`, hand-rolled HTML5 drag, list above the board.** | No dependency; same mechanic as task cards; the columns keep the full width, which the custom columns of the third spec need. Mouse only: the buttons are the keyboard path, as they are today. |
| 2 | The same row in a panel left of the columns. | List and board both visible at any length; each column narrower, long titles cut. |
| 3 | A drag library (`dnd-kit`) for keyboard and touch dragging. | Better drag, at the cost of a dependency in the board's chunk and two drag mechanics on one page. |

**Chosen: 1.** ⚑ The placement (above the board) is my pick: the maintainer was asked twice and has
not chosen. Moving the list to a left panel changes only the page's layout styles.

## Design

### `StoryRow` replaces `StoryCard` and `BacklogRow`

**Amended 2026-12-20, after the design round:** the Move up and Move down buttons and the grip are
the kit's `OrderControls` (`frontend/src/components/OrderControls/`), shared with the board's column
editor; the feature's `StoryOrderButtons` is removed. Where this spec says "`StoryOrderButtons`,
unchanged" read `OrderControls`. Two things follow from the kit component. Its buttons are never
`disabled`: at an end of the list and while an order saves they are `aria-disabled` and ignore
clicks. And after a move, focus stays on the button that was pressed, even when the move made it
the end of the list (the design's rule, replacing today's jump to the other button), so the page's
focus handling and the one test that asserts a disabled button change with it. The drag logic is a
kit hook, `useDragReorder`, which the column editor reuses.

`features/scrum/components/StoryRow.tsx`, one component for both views. Left to right:

```
▲▼  ⠿  US-3  Export TSR history as CSV      14h  5 pts  ▓▓▓░░ 6/14h  (PR)(AL)  ⤢
```

1. **Move up / Move down**: `StoryOrderButtons`, unchanged, stacked at the row's left edge.
2. **Grip** (`GripVertical`): the drag handle, shown to team members only.
3. **Key, then title**: the row's main control. In the sprint view it is a toggle button
   (`aria-pressed`) for the board's story filter, and the selected row takes the active style the card
   has today. In the backlog view, where there is no board to filter, it opens the story, as
   `BacklogRow`'s title does.
4. **Hours chip, points chip.**
5. **Progress**: the bar and label of the first spec (`6/14h` on an `hours` project; today's
   `1/2 tasks · 3/8 pts` on a `points` project), from `storyRollup`. Sprint view only.
6. **Reporter and assignee** (`UserPair`).
7. **Open** (`Maximize2`, "Open US-3") in the sprint view; **Move to <sprint>** in the backlog view.

The controls are siblings, never nested: a button cannot hold a button. Staff, who read the board and
cannot write it, get no buttons 1 and no grip. `StoryCard.tsx`, `BacklogRow.tsx` and their styles are
deleted.

### The list

- A list (`<ul>`) of rows, in rank order, in `.scrum-board__stories`, full width above the columns.
- It grows to five rows, then scrolls inside itself, so the columns stay on screen. The selected row
  is scrolled into view when the filter is set from elsewhere.
- "Clear filter" stays where it is.
- The backlog view uses the same list without the height cap: there the list is the page.
- Narrow screens: the chips and the people wrap under the title; the order buttons, grip and open
  control stay on the first line.

### Drag to reorder

- The grip starts the drag; the row itself is not draggable, so a click on the title is always a
  click. The drag image is the whole row.
- While dragging, a line shows where the row will land (above or below the row under the pointer, by
  its vertical midpoint), and the dragged row is dimmed. The list scrolls when the pointer nears its
  top or bottom edge.
- Drop computes the new id order and calls `reorderStories` once: the same optimistic redraw, focus
  handling, live-region message and 409 path as the buttons. Dropping a row where it started does
  nothing.
- A drag stays inside its list. The task columns ignore a story drag and the story list ignores a task
  drag: each puts its own type on the `DataTransfer` and checks for it.
- While an order is saving, the grip is inert, as the buttons are (`busy`).
- `useGlobalDragEnd` clears the transient state, as on the board.

### Accessibility

- The buttons remain the keyboard and screen-reader path, with their names ("Move US-3 up"). The grip
  is `aria-hidden` and out of the tab order: it offers nothing the buttons do not.
- The toggle's name is the key and title; its pressed state says the board is filtered.
- Tab order in a row: move up, move down, key and title, open.

### Tests

- `StoryRow`: both views' controls; the toggle's pressed state; staff see no order controls; the
  progress label on an `hours` and a `points` project.
- The list: a drag from the grip reorders and calls `reorderStories` with the new ids; a drop in place
  calls nothing; a task drag over the list and a story drag over a column do nothing; the busy state.
- The page's existing order tests (focus, live region, 409) pass unchanged.

## Left to the builder

- Class names and the row's exact spacing, built from the feature's own classes and the kit's
  `IconButton`, `ProgressBar` and `Tooltip`.
- Whether the drag logic is a hook shared with `ScrumBoard`.
- `lint:design` names: the design manifest lists `StoryCard` and `BacklogRow` under scrum. If the lint
  reads those, record the rename in `NAMES_ALLOWLIST` with its reason.
- No release note here: the release commit writes those.
