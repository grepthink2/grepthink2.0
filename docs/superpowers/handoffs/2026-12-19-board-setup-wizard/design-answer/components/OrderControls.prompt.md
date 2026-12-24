# OrderControls

Move up, Move down, then a drag grip, at the start of a row in a list the user orders. The story list's pair, made a kit piece because the column editor uses the same one.

```jsx
<OrderControls name="In review" first={i === 1} last={i === n - 2} onMove={(dir) => move(i, dir)}
  gripProps={{ onDragStart: (e) => startDrag(e, id) }} />
```

- **The buttons are the keyboard path.** Kit `IconButton size="sm"` with `ChevronUp` / `ChevronDown` (14px), named for what they move: "Move In review up". Tooltips "Move up" and "Move down", above and below so neither covers the other button.
- **Off, not disabled.** At an end of the list, and while `busy`, a button keeps focus and is `aria-disabled`: a disabled button would drop the focus the list puts back on the moved row.
- **The grip is mouse only.** `GripVertical` 16px in a 24×32px handle, `aria-hidden`, out of the tab order, `cursor: grab`. Hidden under 768px (no reordering by touch). The list owns the drag: the row is not draggable, so a click in the row is always a click.
- **Layout.** The two buttons stack (28×20px each) with the grip beside them; `gt-order--inline` puts them in a row. Under 768px they sit in a row at 44×44px.
- **After a move** the list puts focus back on the button that was pressed and announces the new place ("In review moved to 2 of 5") in a polite live region.
