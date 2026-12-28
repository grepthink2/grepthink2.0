A small picture of one piece of the interface, built from the kit with invented data, for a guide that would otherwise show a screenshot.

## Use

```jsx
<Scene still place="Add Zoom link" anchor="top" spotlight={{ target: 'input', tag: 'Paste here', align: 'end' }}>
  …
</Scene>
```

In a guide with several steps, the frame stays and its contents change:

```jsx
<Scene place={place} spotlight={spotlight} sceneKey={id} turn={turn}>
  {contents}
</Scene>
```

## Props that matter

- `place`: the page or dialog the picture is of, as the interface names it. It is the caption, read as "Picture of Assignments".
- `spotlight`: the mark on the one control the picture is about (see Spotlight). Everything else loses its colour. Leave it out only in a picture that is not a step.
- `anchor`, default `center`: which part of contents taller than the frame stays in it. `top` for a dialog's title and first fields, `bottom` for its footer.
- `sceneKey`: a new one for each new picture in the same frame. It makes the new contents and their mark arrive.
- `turn`: `next` or `back`, the way the reader went. The contents settle from that side. Left out, they are there at once.
- `still`: nothing arrives, for a gallery.

The frame is as wide as its box and always the same height: 304px, and 288px on a phone. Give it a box with a width of its own; in a row of flex items it has none.

## The consumer supplies

- The contents: kit components at their real size, with invented names and `example.edu` addresses. Any padding round them is yours.
- The sentence beside it. The picture is hidden from screen readers and nothing in it can be reached or pressed, so the sentence must be enough without it.
- A narrow form, where the contents need one. The picture is a container named `gt-scene`: hide a column of yours with `@container gt-scene (max-width: 440px)`.

## Do and don't

- Do show the smallest piece that holds the control: a card, a dialog's footer, three rows of a table.
- Do put a dialog in with `portal={false}`.
- Don't scale the contents down. Let them run off the frame at the end away from the control.
- Don't give anything in it `autoFocus`: it would take focus from the page as the picture appears.
- Don't put an open Popover, Menu or Dropdown in it: it would take the Esc meant for the dialog the picture is in. Draw the rows on a Card.
- Don't use it for the live interface, or for something a person has to read: an EmptyState or a Card is for that.

## Themes

Use the preview's Theme control to see this component in Light and Dark. The stage is
`--gt-surface-sunken` and its contents follow the theme as they do in the app. Under reduced motion a
change of scene keeps its fade and loses its travel.
