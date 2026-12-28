One guide in the Help Center's list: the task, and what you will have at the end. The whole card is one button (the kit's Card with `onClick`).

```jsx
<GuideCard guideId="messages" title="Message someone" outcome="A message sent to a classmate or your TA." icon="MessageSquare" onOpen={open} />
<GuideCard guideId="submit-tsr" number={3} title="Submit a TSR" outcome="Your weekly review of your team, sent to your TA." icon="ListChecks" onOpen={open} />
```

- Title: at most four words, verb first. Outcome: one line, a result and not a description.
- With `number` it is the larger card of the Start here row, and the number takes the icon's place.
- No count of steps, no "new", no progress, no role.
