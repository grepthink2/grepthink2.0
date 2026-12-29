import { describe, expect, it } from 'vitest';
import { inlineMarks } from '../inlineMarks';
import { hasInlineMark } from '../readInline';

describe('inlineMarks', () => {
  it('leaves the four marks and plain text as they are', () => {
    const text = 'A **bold** *word*, `code` and [notes](https://x.y/a_(b)?c=1).\n\nNext, 3 - 2 = 1 and C# too.';
    expect(inlineMarks(text)).toBe(text);
  });

  it('escapes what would open a block, at the start of a line only', () => {
    expect(inlineMarks('# a\n> b\n- c\n12. d\n===')).toBe('\\# a\n\\> b\n\\- c\n12\\. d\n\\===');
    expect(inlineMarks('a # b > c - d 1. e')).toBe('a # b > c - d 1. e');
    expect(inlineMarks('#5 is done, 2.5 points, -1')).toBe('#5 is done, 2.5 points, -1');
  });

  it('adds nothing inside inline code, where a backslash would show', () => {
    expect(inlineMarks('`<b> & ![x]`')).toBe('`<b> & ![x]`');
    expect(inlineMarks('``a ` <b>`` <b>')).toBe('``a ` <b>`` \\<b>');
    // A line that begins inside the code is not a list.
    expect(inlineMarks('`a\n- b`')).toBe('`a - b`');
  });

  it('takes a backtick with no partner as a character', () => {
    expect(inlineMarks('a ` <b>')).toBe('a ` \\<b>');
    // Its partner is not looked for in the next paragraph.
    expect(inlineMarks('a `\n\n<b> `')).toBe('a `\n\n\\<b> `');
  });

  it('keeps an escape the writer typed, and a backslash that ends a line', () => {
    expect(inlineMarks('\\*not italics\\*')).toBe('\\*not italics\\*');
    expect(inlineMarks('a\\\nb')).toBe('a\\\\\nb');
  });

  it('reads any line ending', () => {
    expect(inlineMarks('a\r\n- b')).toBe('a\n\\- b');
  });
});

describe('hasInlineMark', () => {
  it.each(['a **b** c', '**a\nb**', '[a](https://x.y "t")', '[a](<https://x.y>)', '*b*', '_b_', 'a `b`', '[a](https://x.y)', '[a \\[1\\]](https://x.y)'])('finds the mark in %j', (text) => {
    expect(hasInlineMark(text)).toBe(true);
  });
  it.each(['', 'plain', '3 * 4 * 5', 'a snake_case_name', '* one', 'an ` alone', '![a](https://x.y)', '```\na\n```', '`a\n\nb`', '[a](example.edu)', '\\*a\\*', '[x] done', '****', 'a\n\nb'])('finds none in %j', (text) => {
    expect(hasInlineMark(text)).toBe(false);
  });
});
