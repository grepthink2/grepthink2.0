# Wizard

One frame for a flow of named steps over one kept draft. It knows nothing about what the steps collect: board setup, create project and create assignment run on the same component, unchanged.

```jsx
<Wizard
  title="Create a project" description="Five short steps. Nothing is created until the last one."
  steps={[
    { id: 'basics', label: 'Basics', heading: 'Name the project',
      validate: (d) => (d.name.trim() ? {} : { name: 'Give the project a name' }),
      render: ({ draft, set, errors }) => <Input label="Project name" value={draft.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} />,
      summary: (d) => [{ label: 'Project name', value: d.name }] },
    { id: 'skills', label: 'Skills and roles', optional: true, render: … , summary: … },
    { id: 'review', label: 'Review', review: true },
  ]}
  initialDraft={{ name: '', skills: [] }}
  finishLabel="Create project" onFinish={(draft) => api.createProject(draft)} onCancel={() => navigate('/app/projects')}
/>
```

## The flow supplies

- **Steps**, three to six: `id`, `label`, and `render(ctx)` for the fields. `ctx` is `{ draft, set, errors, goTo, readOnly, saving }`.
- **Per-step validity**: `validate(draft)` returns errors by a key the step chooses, or nothing. Put `errors[key]` on the kit field's `error` prop; the kit sets `aria-invalid`, which is how the Wizard finds the first field to focus.
- **The last step's verb** (`finishLabel`) and `onFinish(draft)`. Reject with an `Error` to keep the draft and show its message with "Try again".
- Optionally: `secondaryAction` ("Use defaults", "Skip"), `onCancel` (omit where the wizard cannot be left), `aside`, `note`, a `summary` per step and a last step with `review: true`.

## The Wizard owns

- **The draft.** One object above the steps. It is read from `initialDraft` once, when the Wizard mounts: a parent that refetches on window focus and passes a new object does not reset it. Never key the Wizard on fetched data. The draft is not stored: unmounting ends it.
- **Navigation.** Next validates the current step. Back never validates. A step the user has reached is a button in the Stepper; a step never reached is not.
- **When errors show.** Never while typing and never on blur. After Next (or the final action) refuses a step, that step's errors show and follow the fields live. The step is marked "has errors" in the Stepper and focus goes to the first field with one.
- **The final action** validates every step and lands on the first with an error.
- **Step changes.** The wizard's top is pinned under the page header if it had scrolled past (`--gt-wizard-pin`, default 80px, is the header's height), focus moves to the step's heading, and "Step 2 of 3, Columns" is announced. One 0.2s fade; none under reduced motion.
- **The foot.** Cancel and the secondary action at the start; Back and the primary at the end. While the save is in flight the primary is busy and the rest is inert. Under 768px the foot sticks to the bottom and the primary is full width.
- **Leaving.** With no changes, Cancel leaves. With changes it asks once (the kit's ConfirmDialog); reload and close get the browser's own prompt. In the dialog form, Esc, the scrim and the × do the same as Cancel. An in-app link away is the router's: block it while the draft has changes and ask the same question.

## Steps in the Stepper

not started (a number, not a button) · current (`aria-current="step"`) · done (passed with Next, a check) · visited (reached, then left with Back or the Stepper: keeps its number) · has errors (an alert mark, red). Each label carries hidden text for its state. An `optional` step says "Optional" under its label.

## Containers

- `container="page"`: a card, 760px wide at most (1060px with an `aside`), centred in the page's content.
- `container="dialog"`: the kit's Modal. The Stepper sits in its `tabs` slot, the foot in its `footer`.

## When not to use it

- Fewer than three steps, or a form short enough to read at a glance (about six fields): a plain form.
- Editing something that exists: sections that save on their own (Board settings).
- More than six steps: split the flow. At seven the Stepper only says "Step 4 of 7".
- Steps the user needs to compare side by side.
