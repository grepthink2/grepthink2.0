Move up and Move down buttons, with an optional mouse drag grip, for reordering one row of a list.

## Use

```jsx
<OrderControls name={row} first={i === 0} last={i === columns.length - 1} onMove={(dir) => moveColumn(i, dir)} gripProps={dragHandlers} />
<OrderControls name={story} first={i === 0} last={i === stories.length - 1} onMove={(dir) => moveStory(i, dir)} />
<OrderControls name={story} inline first={i === 0} last={i === inlineStories.length - 1} onMove={(dir) => moveInline(i, dir)} />
<OrderControls name="In review" busy gripProps={dragHandlers} />
```

## Props that matter

- `name`, required: what the row holds, used for the accessible button names ("Move US-3 up", "Move US-3 down").
- `onMove`: called with `'up'` or `'down'` when an active button is clicked or activated from the keyboard.
- `first` and `last`: turn Move up or Move down off at the list's ends with `aria-disabled="true"` so the button stays focusable and ignores clicks.
- `busy`: while a new order is saving, both move buttons and the grip dim, carry `aria-disabled="true"`, and ignore input; the move buttons stay focusable while the grip stays outside the tab order.
- `inline`, default `false`: lays the two buttons side by side in a row (28×28px on desktop) instead of stacked (28×20px). Under 768px both forms lay out in a row at 44×44px with the grip hidden.
- `grip`, default `true`, and `gripProps`: the drag grip renders only when `grip` is true and `gripProps` supplies drag handlers (`onDragStart`, `onDragEnd` or `onDrag`). The grip is `aria-hidden`, out of the tab order, and the only part marked `draggable`.

## The consumer supplies

- The row's `name` and the `onMove` handler that reorders the list.
- Any drag handlers in `gripProps`: the component forwards them and owns no drag state.
- Focus restoration on `[data-direction="up"]` or `[data-direction="down"]` after a move, and a polite live announcement of the row's new position.

## Do and don't

- Do pass the row's short identifier or label as `name` ("US-3", "In review") so screen-reader users know which row each button moves.
- Do omit `gripProps` for lists that reorder with buttons alone, such as a backlog without drag.
- Don't set `draggable` on the whole row when using the grip: keep drag on the grip so clicks anywhere else in the row stay clicks.
- Don't replace `aria-disabled` with native `disabled` while saving: dropping focus breaks keyboard reordering.

## Themes

Use the preview's Theme control to see this component in Light and Dark. Primitive colours stay
fixed. Semantic aliases follow the theme, and raised surfaces step lighter in dark. Use
`--gt-on-primary` on a primary fill and `--gt-on-fill` on other solid fills.
