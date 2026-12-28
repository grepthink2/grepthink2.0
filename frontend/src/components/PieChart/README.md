Shares of one whole, as slices clockwise from 12 o'clock, drawn once when its data is first on screen.

## Use

```jsx
<PieChart label="Class Roster Status" slices={roster} size={200} tooltip />
```

```jsx
<PieChart still label="Contributions" slices={shares} size={140} />
```

Each slice is `{ key, label, value, color }`, where `color` is a token string such as `var(--gt-chart-1)`.

## Props that matter

- `slices`: drawn in the order you give. A slice of 0 is not drawn, and one slice of the whole is a full circle.
- `size`: the side of the square in pixels. The pie's radius is half of it less 10.
- `label`: the chart's name. A screen reader hears it with every slice: "Class Roster Status: Joined 12, Invited 3".
- `ready`: pass `false` until the data is there. The pie draws the first time it is true and the chart is on screen.
- `still`: whole from the first frame, for a pie that mounts again where it has already drawn.
- `tooltip`: shows a slice's dot, name and value while the pointer is on it.

It draws once: a reload, another class or a slider moves the slices at once. While every value is 0 it is an empty ring, and the drawing waits for the first real data. Under reduced motion it is whole at once.

## The consumer supplies

- A legend beside the chart, with the same names, values and colours. The tip is for the pointer only.
- The title above it, and a Skeleton while the data loads.

## Do and don't

- Do use it for two to six parts of one whole.
- Do keep a colour with its item: a person's slice, legend dot and slider share one.
- Don't use it to compare amounts over time or between groups: use bars or a line.
- Don't use a raw colour: a token follows the theme.

## Themes

Use the preview's Theme control to see this component in Light and Dark. The slices take the colours you
pass, and the line between them is `--gt-surface`, so the pie belongs on a surface card.
