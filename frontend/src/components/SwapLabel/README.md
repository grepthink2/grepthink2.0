A label that changes in place, "Copy link" to "Copied": the two crossfade, and the button around them keeps its width.

## Use

```jsx
<Button variant="outline" onClick={() => setCopied(!copied)}>
  <SwapLabel name={copied ? 'copied' : 'copy'} widest={[COPY, COPIED]}>{copied ? COPIED : COPY}</SwapLabel>
</Button>
```

`COPY` and `COPIED` are the two labels, each an icon and its words.

## Props that matter

- `name`: names the label on show. A new value crossfades. Text that changes under the same name changes at once.
- `widest`: every label it can show. They hold the width and are never seen or read.
- Children: the label.

The first label does not fade. A screen reader has the new label alone, from the first frame.

## The consumer supplies

- The state, and what turns the label back.
- An `aria-live` message, when the change must be announced: a button's new name is not.

## Do and don't

- Do use it for a label the clock flips, and for the one beat after a finished action.
- Don't use it for a busy button: Button's `loading` has its own faces.
- Don't crossfade a panel or a card with it.

## DrawnCheck

A tick whose stroke draws once as it mounts. A success Toast has one.

```jsx
<DrawnCheck size={24} still />
```

- `size` in px, default 16. `still` shows it drawn: a visit after the one that finished the action.
- It takes the text colour and is hidden from screen readers: the words beside it say what is done.

`Layers` is the crossfade itself, which SwapLabel and a field's error line share. Use SwapLabel in a screen.

## Themes

Use the preview's Theme control to see this component in Light and Dark. Primitive colours stay
fixed. Semantic aliases follow the theme, and raised surfaces step lighter in dark. Use
`--gt-on-primary` on a primary fill and `--gt-on-fill` on other solid fills.
