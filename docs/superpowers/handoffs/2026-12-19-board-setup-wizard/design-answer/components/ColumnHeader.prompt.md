# ColumnHeader

A board column's head: pip, label, task count, hours.

```jsx
<ColumnHeader label={c.label} index={i} total={columns.length} count={tasks.length} hours={14} />
```

- **Pip** (10px, decorative). Colour follows what the column means: `--gt-border-control` where tasks start, `--gt-accent` in progress (`--gt-focus-ring-color` in dark, where the accent is too dim on the canvas), `--gt-primary` for done. Fill follows the column's place: an empty ring first, a pie that grows across the in-progress columns (`index / (total - 1)`), a full disc last. Two in-progress columns share a colour and differ by fill.
- **Label.** 11px/600, uppercase, 0.05em tracking, `--gt-text-secondary`, one line. When it is cut the kit's Tooltip (focusable, below) shows it whole. A 24-character label is about 170px wide: it is cut in a column narrower than about 265px, which is every board of five or more columns on a laptop.
- **Count.** An 18px pill on `--gt-surface`, 10.5px/600, with hidden "Tasks:".
- **Hours.** "14h", 11px, `--gt-text-tertiary`, pushed to the end. The sum of the column's estimates.

The consumer supplies the label, the column's place and the two numbers.
