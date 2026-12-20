# Stepper

A flow's steps as an ordered list inside a `<nav>`. The TSR round specified it; this round adds a step's `optional` mark, the `visited` state and `compact`.

```jsx
<Stepper current={1} onStepClick={(id) => goTo(id)}
  steps={[{ id: 'estimates', label: 'Estimates' }, { id: 'columns', label: 'Columns' }, { id: 'repos', label: 'Repositories', optional: true }]} />
```

- **Semantics.** `<nav aria-label>` around an `<ol>`; the current step has `aria-current="step"`. Steps are buttons, not links and not tabs: a flow has one route and is filled in order.
- **States.** Upcoming: the number in a 1.5px `--gt-border-control` ring, not interactive. Current: solid `--gt-primary`, number in `--gt-on-primary`, label 600. Done: `--gt-primary` ring, `--gt-primary-soft` fill, a check. Visited: the done ring with the number kept (no check). Error: `--gt-error` ring, `--gt-error-soft` fill, an alert mark, label in `--gt-error-text` 600.
- **Never colour alone.** Each label carries visually hidden "Step 2: …, completed / current step / visited, not complete / has errors / not started".
- **Buttons.** With `onStepClick`, done, visited and error steps are buttons to that step. Upcoming steps and the current one are not.
- **Sizes.** Marker 28px, numbers 12.5px/600. Labels 12.5px/20px. "Optional" 11px under the label. Connectors 2px, `--gt-border`, `--gt-primary` after a done step.
- **Compact.** Under 768px, or with `compact` at any width: "Step **2** of 3 · **Columns**" over a 4px meter (decorative; the sentence carries the number). An optional step adds "(optional)"; steps with errors elsewhere add "· 1 step has errors".

The consumer supplies the steps and `current`; a Wizard sets each step's `state`.
