A small floating panel hung from a button (settings, a short form, a Menu), which closes on Esc or a press outside and never traps focus.

## Use

```jsx
<Popover
  open={open}
  onClose={() => setOpen(false)}
  anchor={<IconButton ariaLabel="Board settings" onClick={() => setOpen(!open)}><Settings size={16} /></IconButton>}
>
  …a heading and two Toggles, in a 240px column
</Popover>
```

## Props that matter

- `open` and `onClose`: Esc and a press outside call it. An open popover takes Esc first, so one inside a dialog closes alone. An Esc that ends an IME composition in a field inside it stays the field's.
- `anchor`: the control it hangs from, rendered whether or not it is open. Its `onClick` toggles `open`.
- `placement`, default `bottom` (or `top`); `align`, default `start` (or `end`, for an anchor near the right edge). It sits 6px from the anchor.
- `size`, default `md`; `sm` has a smaller radius and tighter padding.
- `padded`, default `true`; `false` for a Menu, which brings its own padding.
- Other props (`role`, `aria-labelledby`, `className`) reach the panel.

- `glideKey`: a name for what the panel holds (a step, a view). When it changes, the panel glides to its new height.

The panel is at least 180px wide; give its content the width it needs. It settles in from its anchor's side and goes back the same way. While it leaves it takes no pointer and no key, and it goes on showing its content.

## The consumer supplies

- The anchor and `open`, the content, and a name for the panel when it holds more than a menu (`role="dialog"` with `aria-labelledby`).

## Do and don't

- Do use a Popover for a few controls that belong to one button; a Menu inside one for a list of actions.
- Do use an InfoPopover for an explanation behind an ⓘ.
- Don't put a long form in a Popover: that is a Modal or a Drawer.

## Motion for a card of your own

The kit's cards share these, and the bundle exports them. A card that is none of the kit's takes them rather than a time of its own.

- `usePresence(open, ref)` keeps a card in the page while it leaves. Render it while `mounted`, and give it its leaving class while `leaving`; `opened` says it opened after the first render. The element is inert as it leaves, and goes when its own animation has ended. Opened again meanwhile, it arrives again.
- `useHeld(value)` is the last value there was: what a leaving card goes on showing when its item has been cleared.
- `useGlideHeight(ref, key)` glides an element to its new height when `key` changes. Modal and Popover take the key as `glideKey`.
- `motionTokens()` reads the motion tokens as numbers and easings, and `play(el, frames, timing)` is `element.animate()`, or nothing where there is no time to play.
- `settled(el)` resolves when an element's own animations are over, `canAnimate()` says whether the browser can tell, and `whenOnScreen(el, seen)` runs once when an element comes into the window. `nearWindow(items)` picks the items of a list that are in or just outside it.

## Themes

Use the preview's Theme control to see this component in Light and Dark. Primitive colours stay
fixed. Semantic aliases follow the theme, and raised surfaces step lighter in dark. Use
`--gt-on-primary` on a primary fill and `--gt-on-fill` on other solid fills.
