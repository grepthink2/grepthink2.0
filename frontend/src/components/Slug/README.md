The banana slug, crossing the foot of a page once, for a page that is not there or has nothing on it.

## Use

```jsx
<Slug visit={visit} />
```

Put it last inside a `position: relative` box, under an EmptyState. It crosses along the foot of that box: 48 by 24px, left to right, in 45 seconds, at one speed.

## Props that matter

- `visit`: which visit to the page this is. In the app it is the router's `location.key`. The slug crosses once for each visit, however often the page renders again or reads its data again; a new visit starts a new crossing.

## The consumer supplies

- The box it crosses: `position: relative`, as wide as the page's column and with at least 24px free at its foot, so the slug covers no text.
- The words. The slug says nothing, and is hidden from screen readers.

## Do and don't

- Do use it on a not-found page, an "is not here" state, or Home's empty schedule.
- Don't use it beside data, an error, a refusal or a deadline, or in a dialog.
- Don't use it as a progress or loading sign: it means nothing is happening.
- Don't bring it back under reduced motion, where it is not drawn at all.

## Themes

Use the preview's Theme control to see this component in Light and Dark. The body is `--gt-gold` in
both. The outline is `--gt-ucsc-blue-text`: the mark's blue in light, and a lighter step of it in dark,
where the blue would be lost.
