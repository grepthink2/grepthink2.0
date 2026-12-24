# ColumnEditor

The board's columns as an ordered list, top to bottom as the board reads left to right. One component for the setup wizard's second step (`mode="setup"`) and for Board settings (`mode="settings"`).

```jsx
const [columns, setColumns] = useState(() => withKeys(board.columns));
<ColumnEditor columns={columns} onChange={setColumns} errors={refused ? validateColumns(columns) : {}} />
// save: toPayload(columns) → [{ id?, label }]
```

- **Rows.** Order controls or an anchor mark, the position, the label field, then what the column means or holds, then Remove.
- **Anchored rows** (first and last) are renamed only. They are not dimmed and their field is the same field. In place of order controls they carry an icon (`Flag`, `CircleCheck`) and in place of Remove the text "Tasks start here" / "Counts as done", on a `--gt-surface-muted` band at the list's two ends.
- **Between them**: kit `OrderControls` (Move up, Move down, grip) and Remove (`X`). Move up is off on the second row and Move down on the second-to-last: nothing passes an anchored row.
- **Label.** Kit `Input`, 1 to 24 characters, the counter shown from 18. Named "Name of the first column", "Name of column 3", "Name of the last column".
- **Add column** inserts a row above the last one, focused, empty. Off at eight.
- **Remove** is off at four, and in `settings` for a column that holds tasks (its count shows in the row: "3 tasks").
- **A control that is off says why**, in its Tooltip and in a line under the list: "A board needs at least 4 columns, so none can be removed.", "8 is the most a board can have. Remove a column to add another.", "A column that holds tasks can't be removed. Move its tasks to another column first."
- **Errors**, on the row's field, only once the list has been refused: "Give this column a name"; "Another column is already called TODO" (ignoring case; the later row gets it).
- **Drag.** From the grip only. The dragged row dims to 0.4; a 2px `--gt-accent` line shows where it lands (before or after the row under the pointer, by its midpoint). A drop on an anchored row does nothing.
- **Announcements** (polite): "In review moved to 2 of 5", "Column added at 4 of 5", "Blocked removed".
- **Preview.** Under the list, "Your board": the column headers in order, each with its pip. Past five columns it scrolls sideways and says the board will too.
- **Read only** (`readOnly`, class staff): the columns as a text list with their pip and meaning. **Disabled** (`disabled`): every control off while a save is in flight.
- **Phones.** Each row is two lines: the field and Remove, then the order buttons (44px) and the meaning. No grip.

The word "stage" never appears: the interface says "Tasks start here", "In progress" and "Counts as done".
