An opened guide, one step at a time: a sentence, then its scene, in the kit's Drawer (560px, full width on a phone).

```jsx
<GuidePlayer guide={guide} step={step} onStep={setStep} onClose={close} onGo={goThere} scenes={scenes} open={open} />
```

- Next and Back are the foot. "Take me there" is not: it stands under the picture of the place it opens, with an arrow. Do not move it into the foot.
- On the last step "Take me there" is the primary button and Next becomes Done, outline.
- Right and Left arrows change the step; focus follows to the sentence, which is announced with its position. Esc, the × and Done give focus back to the card.
- `onGo` closes the player first, then opens the page or the dialog.
