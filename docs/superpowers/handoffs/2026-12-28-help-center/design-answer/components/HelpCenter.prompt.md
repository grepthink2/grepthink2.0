The page at `/app/help-center`, for one reader. It goes in the app shell, under the header's own "Help Center".

```jsx
<HelpCenter reader={{ label: 'Student', class: 'CSE 115A' }} set={sets.student} guides={guides} scenes={scenes} contact={contact}
  openId={params.guide} step={step} onOpen={openGuide} onStep={setStep} onClose={closeGuide} onGo={goThere} />
```

- Give it one role's `set`. It never learns there are others, and neither may the reader: no switch, tab, filter or empty group.
- Leave `set` and `reader` out while the classes load, and skeleton cards show.
- An `openId` outside the set opens nothing; the page shows as usual.
