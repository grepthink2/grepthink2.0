The mark on the one control a scene is about: everything else in the picture loses its colour, and an ink ring with a one- or two-word tag goes round the control. Scene renders it, so you pass it as Scene's `spotlight` and do not place it yourself.

```jsx
<Scene place="Project Request" anchor="bottom" spotlight={{ target: '[data-spot]', tag: 'Press', align: 'end' }}>…</Scene>
```

- One per scene. A scene that needs two is two steps.
- The tag says what the hand does: "Press", "Type here", "Paste here", "Pick one", "Drag", "Copy". It never repeats the control's name; the sentence has it in bold.
- `side: 'beside'` first. Where the control fills the width, `align: 'end'`, so that the tag clears the label at the start.
- Mark the control with `data-spot` in the scene. For a slider's thumb, give a function that returns its box.
- Not for the live interface: there, use focus, `selected` or the feature-tip dot.
