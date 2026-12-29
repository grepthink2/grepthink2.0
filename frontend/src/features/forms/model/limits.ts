/** What the server accepts in a form and in an answer. */
export const LIMITS = {
  blocks: 60,
  /** A question. A Section's or a form's title is `title`. */
  question: 200,
  title: 200,
  /** Guidelines, a note for the team, an introduction, a Text. */
  markdown: 2000,
  placeholder: 200,
  unit: 8,
  optionsMin: 2,
  optionsMax: 12,
  option: 80,
  steps: [1, 0.5, 0.1],
  /** The answers themselves. */
  short: 500,
  long: 10000,
} as const;
