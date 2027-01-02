The one dialog shell: a titled sheet over a dimmed page, for a short form or a message someone must deal with before going on.

## Use

```jsx
<Modal
  open
  onClose={close}
  portal={false}
  title="Edit project"
  subtitle="Bike Share Map · Team 4"
  footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button onClick={close}>Save changes</Button></>}
>
  <p>Your team sees the new name and description as soon as you save.</p>
</Modal>
```

`portal={false}` renders the dialog in place, inside its parent: what a canvas artboard or a gallery wants. In a screen, leave it out. The dialog then renders in `<body>` above everything, moves focus in and keeps Tab inside, locks the page's scroll, and gives focus back to the button that opened it when it closes.

## Props that matter

- `open` and `onClose`: Esc, a click on the scrim and the × call `onClose`, for the topmost dialog only.
- `title` names the dialog (a visible heading, never the HTML `title` attribute); `subtitle` describes it. With no title, give it an `ariaLabel`.
- `footer`: the action row pinned under the body, right-aligned. Outline Cancel first, then the primary action.
- `size`, default `md`: `sm` 400px (confirms, messages), `md` 560px (forms), `lg` 760px (a wide form with tabs).
- `variant`, default `form`: `form` puts an 18px title on the left and the footer over a hairline; `message` centres a 28px title.
- `tabs`: a Tabs strip under the title, for a form in sections. It is as wide as the body's fields, and stays put, with a gap under it, while they scroll.
- `closeDisabled`: holds the dialog open while it saves. The × is disabled, and Esc and the scrim do nothing.
- `initialFocusRef`: what takes focus on open. Without it, an element marked `data-autofocus`, then the first field, then the sheet. A touch screen skips the first field, whose focus would bring up the keyboard: mark a field `data-autofocus` only when typing in it is all the dialog is for (a class code).
- `glideKey`: a name for what the sheet holds, such as the chosen tab. When it changes, the sheet glides to its new height. A view of its own, reached from the one before, also turns: `useModalTurn`, below.
- `onBack`: a back arrow left of the title, for a view of this dialog or a form opened from another one. `backLabel` names it (default "Back"), and says where it goes: "Back to Settings". `closeDisabled` holds it with the ×.
- `hideClose` drops the ×; `role="alertdialog"` is for a confirmation (ConfirmDialog sets it).
- `bodyLabel` makes a long read a named, focusable scroll region, so the keyboard can scroll it.
- `tone="dark"` is the landing page's look (What's new). The app stays light.

The header and footer stay put while the body scrolls, up to 88% of the window's height. On phones the sheet keeps 12px margins and the footer buttons stretch.

The sheet settles in from below and goes back the same way while the scrim fades. It shows its title and body until it is gone, so keep them while it closes. A dialog that opens in the same update as another closes keeps the scrim: only the sheets move.

## The consumer supplies

- `open`, and an `onClose` that sets it false.
- The title, and the footer's buttons with their own handlers: `loading` on the submit button while it saves, with `closeDisabled` on the dialog.
- The body: fields with visible labels, or a short message.

## Do and don't

- Do use one Modal per task, sized to its content.
- Do give a second step a view of its own in the same dialog (`glideKey`, `useModalTurn`, `onBack`), and keep what was typed in the first.
- Don't open a dialog over a dialog, but for a question or a short form that comes back to the same place, and then give the form an `onBack`. A delete inside a dialog is an InlineConfirm row; a destructive action on a page is a ConfirmDialog.
- Don't use a Modal for a side panel that keeps the page in view: that is a Drawer.
- Don't put the primary action anywhere but the footer.

## useDialog

The behaviour Modal, Drawer and ConfirmDialog share, for a dialog shell the kit does not have: `useDialog({ open, onClose, closeDisabled, initialFocusRef, sheetRef, inPlace })` returns `{ mounted, closing, onScrimDown }`. Render while `mounted`, add your closing class while `closing` (it stays mounted, and inert, until the sheet's own animation ends), and put `onScrimDown` on the scrim's `onMouseDown`. It keeps the stack of open dialogs, so Esc and the scrim reach only the topmost; moves focus in and keeps Tab inside `sheetRef`; locks the page's scroll; and gives focus back on close. `sheetRef` goes on the sheet, directly inside the scrim: when one dialog replaces another, both scrims carry `data-swap`, for a stylesheet to show the new one at once and clear the old one. `inPlace` turns all of that off, for a dialog drawn in a gallery. The stack and the lock are exported too, as `pushDialog`, `popDialog`, `isTopDialog`, `lockBodyScroll`, `openScrim` and `closeScrim`. So are `focusInside(sheet, field)`, which puts focus where a dialog does as it opens, and `canTakeFocus(element)`.

## useModalTurn

For a dialog that moves on to a view of its own and back, such as a list to its form: `useModalTurn({ view, turn, open })` returns a ref for the Modal, which takes `view` as its `glideKey` and an `onBack` while the form shows.

- `view` names what the dialog shows, and is the Modal's `glideKey` too.
- `turn` says which way the last change of view went. `next` settles the new title and body from the right and puts focus in the view, at its top; `back` settles them from the left and gives focus back to the button that opened it. Leave it out for tabs, and for content that has loaded.

## useTurn

The same for a card that is not a Modal (the chat window): `useTurn(cardRef, { view, turn, open, parts, focus })`. When `view`, the name of what the card shows, changes with a `turn`, the elements `parts()` returns settle from that side, and then `focus(turn, { view, opener })` gives the new view its focus: `view` is the one that was left, and `opener` what was pressed to leave it. It is not called when focus was moved out of the card on purpose. A key still held down from the turn does nothing in the new view.

## Themes

Use the preview's Theme control to see this component in Light and Dark. Primitive colours stay
fixed. Semantic aliases follow the theme, and raised surfaces step lighter in dark. Use
`--gt-on-primary` on a primary fill and `--gt-on-fill` on other solid fills.
