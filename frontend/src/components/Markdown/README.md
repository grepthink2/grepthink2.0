Renders a user-written Markdown body (a comment, a task description, a project description) with GitHub's extras, safely and in the kit's type.

## Use

```jsx
<MarkdownText>{COMMENT}</MarkdownText>
<MarkdownText variant="document">{DESCRIPTION}</MarkdownText>
<MarkdownText marks="inline">{QUESTION}</MarkdownText>
```

## Props that matter

- The Markdown, as a string child.
- `variant`, default `compact`: the dense look of comments and scrum card descriptions; `document` is a full page body (a project description), with headings and more room.
- `marks`, default `all`; `inline` renders four marks only (bold, italics, inline code and links) in paragraphs, for a short text such as a question or its help line. A heading, a list, a table, an image, HTML, a bare address, or a link to anything but an http or https address shows as the characters typed.
- `className`: goes on the `.gt-md` wrapper.

By default it renders GitHub-flavoured Markdown: tables, task lists (shown checked or not, never clickable), strikethrough and autolinks. Links open in a new tab, except in-page and mail links. No media ever loads: an image becomes a link to it. Raw HTML shows as the characters typed.

## The consumer supplies

- The text, as the person wrote it. Nothing needs escaping first.

## Do and don't

- Do use it for anything a person typed in Markdown, so every surface renders it the same way.
- Don't render user text with your own HTML: this is the one safe renderer.
- Do use `inline` to show what a MarkdownField wrote.
- Don't use `document` inside a card or a comment thread; it is for a page's main body.

## The four marks

What `marks="inline"` reads is there for a component that edits it, as MarkdownField does:

- `hasInlineMark(text)`: whether there is a mark to read, so whether the text reads differently from how it was typed.
- `readInline(text)`: its paragraphs, and each character that shows, with its marks and where it was typed.
- `inlineMarks(text)`: the text with everything but the four marks escaped. `escapeForInline(text)` also says where each character was typed, and `onlyHttpLinks(text)` is the remark plugin that shows the other links as typed.

## Themes

Use the preview's Theme control to see this component in Light and Dark. Primitive colours stay
fixed. Semantic aliases follow the theme, and raised surfaces step lighter in dark. Use
`--gt-on-primary` on a primary fill and `--gt-on-fill` on other solid fills.
