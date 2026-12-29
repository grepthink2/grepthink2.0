The mark on the one control a Scene is about: everything else loses its colour, and an ink ring with a short tag goes round the control.

## Use

You pass it as Scene's `spotlight` and do not place it yourself.

```jsx
<Scene still place="Project page" spotlight={{ target: '[data-spot]', tag: 'Press', side: 'beside' }}>
  …
</Scene>
```

## Props that matter

- `target`: the control, as a CSS selector inside the scene (put `data-spot` on it), or a function that is given the scene's element and returns a box in the window's coordinates, for something with no element of its own, such as a slider's thumb.
- `tag`: one or two words for what the hand does: "Press", "Type here", "Paste here", "Pick one", "Drag". Left out, only the ring shows.
- `side`, default `auto`: above the ring, or below it when there is no room above. `beside` is to its right, and falls back to `auto` where the picture is too narrow. `top` and `bottom` hold it to one side.
- `align`, default `start`: which end of the ring the tag lines up with, above or below it.
- `still`: it is there at once.

It measures the control, and measures again when Scene renders, when the picture changes size and when the fonts arrive. Contents that change by a state of their own do not move it, so keep that state above the Scene. It arrives once, after the picture: the colour drains, then the ring settles. Nothing loops.

## The consumer supplies

- The control, whole and inside the frame. With no control to find, nothing is marked.
- The sentence that names the control. The mark is hidden from screen readers.

## Do and don't

- Do mark one control in a picture. A picture that needs two is two steps.
- Do try `side: 'beside'` first: there the tag covers least. On a field that fills the width, use `align: 'end'`, clear of the label.
- Don't repeat the control's name in the tag.
- Don't use it on the live interface: there, use focus, `selected` or the NewDot.

## Themes

Use the preview's Theme control to see this component in Light and Dark. The ring and the tag are
`--gt-surface-inverse`, with a line of `--gt-text-inverse` on both sides of the ring, so it shows on any
ground. The colour is taken away with a backdrop filter; a browser without one keeps the colour, and the
ring still marks the control. Under reduced motion the mark is there at once.
