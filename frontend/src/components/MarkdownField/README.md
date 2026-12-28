A text field for a short text with four marks (bold, italics, code and links), which shows under it how the text will read.

## Use

```jsx
<MarkdownField label="Question" value={question} onChange={setQuestion} />
```

With a help line and a placeholder:

```jsx
<MarkdownField label="Introduction" helperText="Your teams read this first." placeholder="What is this review for?" value={intro} onChange={setIntro} />
```

## Props that matter

- `label`, required: the field's visible label. It names the group of marks too ("Marks for Question").
- `value` and `onChange`: the Markdown as typed. `onChange` gets the text, not an event.
- `helperText`, `error` and `placeholder`, as on every field.
- `rows`, default 2: the starting height. The box grows with its text up to 260px, and then scrolls.
- `maxLength`, default 2000: a soft limit. The count shows once the text is over 80% of it, and past it the field is flagged while the text is kept.
- `textareaRef`: the `<textarea>`, to move the focus there.

Each mark is a button and a shortcut, with Cmd on a Mac and Ctrl elsewhere: Bold (B), Italics (I), Code (E) and Link (K). It wraps the selected words and keeps them selected. When all of them carry the mark already, it takes the mark off them, and leaves it on the words around them. With nothing selected it marks the word the caret is in, or opens an empty mark to type in. The browser's undo takes a press back. A press that Markdown has no way to write does nothing. Link asks for an address in a small popover and refuses one that is not http or https, with the words `LINK_ERROR` holds. On words that are a link, it takes the link off.

Once the text has a mark, "Reads as" shows it as its reader will see it. Plain text is its own preview, so nothing shows for it.

The edits are functions of a text and a selection, `{ text, from, to }`: `toggleMark(edit, 'bold')`, `addLink(edit, address)` and `withoutLink(edit)`, which is null when the selection is on no link.

## The consumer supplies

- The label, the value, and the error text when the limit is passed. The form refuses to save while it is over.
- The same reading where the text is shown: `MarkdownText` with `marks="inline"`.

## Do and don't

- Do use it for a question, a help line or an introduction: a few sentences with a word to stress or a page to link.
- Don't use it for a long page with headings and lists: those show as typed here.
- Don't use it for plain text: that is a Textarea.
- Don't add buttons of your own to the marks.

## Themes

Use the preview's Theme control to see this component in Light and Dark. Primitive colours stay
fixed. Semantic aliases follow the theme, and raised surfaces step lighter in dark. Use
`--gt-on-primary` on a primary fill and `--gt-on-fill` on other solid fills.
