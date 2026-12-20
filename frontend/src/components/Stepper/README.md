An ordered path through a form, with each step's status and buttons to return to steps you've reached.

## Use

```jsx
<Stepper steps={steps} current={current} onStepClick={(_, index) => setCurrent(index)} />
```

Use the compact summary when you only have room for the current step and its position.

```jsx
<Stepper steps={steps} current={2} compact ariaLabel="Board setup progress" />
```

## Props that matter

- `steps` contains a `label`, an optional stable `id`, an optional `state`, and an `optional` flag that marks a step as skippable in the label.
- `current` is the zero-based position of the current step and defaults to `0`. Steps before it default to `done`, and steps after it default to `upcoming`.
- `state` overrides that default for other steps. Use `visited` for a step the user reached and left without completing. It keeps its number. `done` shows a check, and `error` shows an alert mark. On the current step, only `error` changes the appearance, and the step still carries `aria-current="step"`.
- `onStepClick(id, index)` enables buttons for done, visited and errored steps other than the current step. If you omit a step's `id`, the callback receives its index for both arguments.
- `ariaLabel` names the navigation landmark and defaults to `Progress`.
- `compact` shows the text summary over a decorative meter at any width. The same summary appears below 768px or when there are seven or more steps. It includes the current label, its optional mark, and the count of steps with errors.
- `className` adds a class to the navigation landmark.

## The consumer supplies

- A list of steps in order, an index into that list, and any states that differ from the defaults.
- The behaviour on returning to a step, including updating `current` and moving focus to the new step's content.

## Do and don't

- Do choose short, distinct labels. Long labels are truncated visually and remain available to screen readers.
- Do provide Back and Next controls in the form so the user can move through it in compact mode.
- Use Tabs when the user can switch freely among panels of equal standing.

## Themes

Use the preview's Theme control to see both Light and Dark. Markers, labels, error icons, and focus rings follow the theme's semantic tokens. Screen readers get the step number, full label, and status.
