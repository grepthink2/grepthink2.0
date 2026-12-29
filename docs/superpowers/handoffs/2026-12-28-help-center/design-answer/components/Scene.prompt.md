A small, inert picture of one piece of the interface, built from kit components at their real size with invented data. It stands where another help page would put a screenshot.

```jsx
<Scene place="Add Zoom link" anchor="top" spotlight={{ target: '[data-spot] input', tag: 'Paste here', align: 'end' }}>
  <Modal open portal={false} onClose={noop} title="Add Zoom link">…</Modal>
</Scene>
```

- Put kit components in it, never markup that copies one. Layout of your own uses the `.gt-scene-*` parts.
- Nothing in it answers: the stage is `inert`, hidden from assistive technology and takes no pointer. The sentence beside it must stand without it.
- The frame is always the same size (304px high, 288px on a phone). Taller contents run off it: choose which end with `anchor`.
- Dialogs go in with `portal={false}`.
- `SCENES.md` has the rules for a new one.
