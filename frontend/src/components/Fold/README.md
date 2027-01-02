Content that opens in the flow of the page: the row grows to its content's height while the content fades in, and the reverse as it closes.

## Use

```jsx
<Fold open={open}>
  <div style={{ paddingTop: 12 }}>
    <Card>Demo on Friday. Ben brings the test plan.</Card>
  </div>
</Fold>
```

**A gap belongs to the fold.** The 12px above the card is padding inside the fold. As a margin on the Fold, or a `gap` of the box around it, it would stay behind when the content has folded, and then go in one frame.

## Props that matter

- `open`: folds it in and out. Closed, the content is not in the page. Open from the start, it does not move.
- `appear`: plays the arrival on the first render too, for a row just added to a list. FoldList does this for you.
- `onLeft`: runs once when it has folded and is out of the page.
- `as`: `div` (the default) or `li`.

While it leaves, the content is inert and keeps what it last held, so you can clear the message in the same update that closes it. Opened again meanwhile, it turns round from where it is. It clips only while it moves, so focus rings and menus are whole at rest.

## The consumer supplies

- The state behind `open`, and `aria-expanded` on the button that turns it.
- Focus, when the opened content should take it: call `focus({ preventScroll: true })`. The row is still short at that moment, and the Fold brings the field into view once it has its height.

## Do and don't

- Do use an Alert's or an InlineConfirm's own `open` for a message or a question: they fold already.
- Don't fold a row of a real table: a table row cannot. Fade it.
- Don't fold a panel over the page: that is a Popover or a Modal.

## FoldList

A list whose items fold in and out as `items` changes. A removed item stays in its place, inert, until it has folded.

```jsx
<FoldList
  as="div"
  items={members}
  itemKey={(member) => member.id}
  empty="No members yet."
  renderItem={(member) => (
    <div className="ds-row" style={{ alignItems: 'center', paddingBottom: 8 }}>
      {member.name}
      <Button variant="outline" size="sm" onClick={() => remove(member.id)}>Remove</Button>
    </div>
  )}
/>
```

- `items`, `itemKey` and `renderItem`: the space between rows goes inside what `renderItem` returns.
- `resetKey`: a new value swaps the whole list at once. Give it whatever a sort, a filter, a page or another class changes.
- `empty`: shows in the list's place once the last item has folded, so the two never stand together.
- `as`: `ul` (the default), `ol` or `div`. `className` goes on the list, `itemClassName` on each row, `aria-labelledby` names the list by its heading.

Render it once its data is there, with the skeleton in its place until then. A list that is rendered empty and then filled folds in its rows as if they had just been added.

More than 20 items that come or go in one update do not fold: the list swaps at once.

## useStagger

`useStagger(listRef, ready, { items, lists, arrivalKey })` plays a list's arrival once: when `ready` first turns true and the list is on screen. Each item fades in and rises a little, each gap half the one before.

- Call it above the list, where the skeleton is. A list that is ready on the first render, its data already loaded, does not play.
- `items`: a selector for what arrives. The list's children by default.
- `lists`: a selector for the lists inside the element, when they stand side by side (a board's columns). They arrive as one, each in turn.
- `arrivalKey`: a new value is a new arrival (another class). Take it from the data on show, not from the selection: a selection changes while the last class's rows are still there, and they would play in place of the new ones. A sort, a filter or a refetch is not a new arrival.

## useReorder

`useReorder(rootRef, { order, moved, resetKey })` glides the elements that carry `data-reorder-id` inside `rootRef` from their old places to their new ones when `order`, their ids in one string, changes.

- `moved`: the id a person moved. It settles last, ringed in the accent until it rests. Set it with the order that moves it, and clear it for a change that is not the person's.
- `resetKey`: a new value moves nothing: a filter, another class.
- `sorted`: for a list a person sorts by its headers. `order` then names the sort ("name asc") and not the ids: rows with both places in the window glide, and one that comes into it fades in. A filter or a page leaves the sort as it was, and so moves nothing. Table does this by itself.
- Ids may sit in different columns under one root. The root's own top left corner should stay where it is as its rows move.

## Themes

Use the preview's Theme control to see this component in Light and Dark. Primitive colours stay
fixed. Semantic aliases follow the theme, and raised surfaces step lighter in dark. Use
`--gt-on-primary` on a primary fill and `--gt-on-fill` on other solid fills.
