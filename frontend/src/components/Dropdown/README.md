A button that shows the current choice and opens a menu of the others, for picking one thing from a short list in a toolbar, a filter or a pager.

## Use

```jsx
<Dropdown label="Rows per page" compact value={size} onChange={setSize} options={SIZES} />
```

With an icon before the choice:

```jsx
<Dropdown defaultOpen label="Course status" icon={<ListFilter size={15} />} value={status} onChange={setStatus} options={STATUSES} />
```

## Props that matter

- `label`, required: what is being chosen. It is not drawn. It names the menu, and the button together with the current choice ("Rows per page: 25").
- `options`: `{ value, label, disabled? }` items, in the order they show.
- `value` with `onChange`, which receives the new value, not an event. Picking the current choice again closes the menu and calls nothing.
- `icon`: 14 to 16px, before the current choice.
- `compact`: 32px instead of 36px. Both are 44px on phones, and so is each row.
- `defaultOpen`: starts with the menu open and takes no focus, to show it on a page like this one. An app screen leaves it out.
- `disabled`; other button props and `ref` reach the button, `className` the wrapper.

A click, Enter, Space or an up or down arrow opens the menu on the current choice. The arrow keys, Home and End move, Enter or Space picks, and Esc closes without picking. Focus goes back to the button. The menu opens under the button, or over it when there is no room below, and stays inside the window.

## The consumer supplies

- The label, the options, and the state behind `value`.
- Visible words beside the button when the choice alone doesn't say what it is ("Rows per page" before "25"). Mark them `aria-hidden`, since the button's name already has them.

## Do and don't

- Do use it where the choice takes effect at once: a filter, a page size, a sort.
- Do use a Select in a form, where a label, a help line and an error belong to the field.
- Don't put actions in it: a list of things to do is a Menu.
- Don't put it inside a box that clips what overflows it: the menu hangs from the button.

## Themes

Use the preview's Theme control to see this component in Light and Dark. Primitive colours stay
fixed. Semantic aliases follow the theme, and raised surfaces step lighter in dark. Use
`--gt-on-primary` on a primary fill and `--gt-on-fill` on other solid fills.
