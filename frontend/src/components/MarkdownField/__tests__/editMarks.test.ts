import { describe, expect, it } from 'vitest';
import { readInline } from '@/components/Markdown/readInline';
import { addLink, toggleMark, withoutLink, type Edit, type MarkName } from '../editMarks';

/** 'a |b| c' is a text with "b" selected; 'a ‖b' has a caret. */
function at(marked: string): Edit {
  if (marked.includes('‖')) {
    const from = marked.indexOf('‖');
    return { text: marked.replace('‖', ''), from, to: from };
  }
  const [before, inside, after] = marked.split('|');
  return { text: before + inside + after, from: before.length, to: before.length + inside.length };
}
const shown = ({ text, from, to }: Edit) =>
  from === to ? `${text.slice(0, from)}‖${text.slice(from)}` : `${text.slice(0, from)}|${text.slice(from, to)}|${text.slice(to)}`;

describe('toggleMark', () => {
  it.each<[MarkName, string, string]>([
    // Part of the marked words: the mark comes off that part.
    ['bold', '**one |two| three**', '**one** |two| **three**'],
    ['italics', '*one |two|*', '*one* |two|'],
    ['code', '`one |two| three`', '`one `|two|` three`'],
    // Beside or across marked words: one mark, not two that touch.
    ['bold', '**a**|b|', '**a|b|**'],
    ['italics', '*a*|b|', '*a|b|*'],
    ['bold', '**one |two** three|', '**one |two three|**'],
    ['bold', '**|a** b **c|**', '**|a b c|**'],
    ['bold', '**|a** and **b|** c', '**|a and b|** c'],
    // Across another mark, or a link.
    ['italics', 'a |b **c| d**', 'a *|b **c|*** **d**'],
    ['bold', 'a |b [c| d](https://x.y)', 'a **|b** [**c|** d](https://x.y)'],
    ['bold', 'see |the [notes](https://x.y) now|', 'see **|the [notes](https://x.y) now|**'],
    // Inside code a mark is only characters, so it takes all of the code.
    ['bold', '`one |two| three`', '**`|one two three|`**'],
    // Code around a backtick.
    ['code', '|a ` b|', '``|a ` b|``'],
    ['code', '|a `x`|', '`|a x|`'],
    // Each paragraph has a mark of its own.
    ['bold', '|one\n\ntwo|', '**|one**\n\n**two|**'],
    ['bold', '**|one**\n\n**two|**', '|one\n\ntwo|'],
    // Characters that only look like marks stay.
    ['italics', 'foo_|bar|_baz', 'foo_*|bar|*_baz'],
    ['bold', 'a__|b|__c', 'a__**|b|**__c'],
    ['italics', '3 * |4| * 5', '3 * *|4|* * 5'],
    ['code', '`|a*b*c|`', '|a\\*b\\*c|'],
    // The rest of the text is left as it was typed.
    ['bold', '__a__ _b_ |c|  \n- d ', '__a__ _b_ **|c|**  \n- d '],
    ['bold', '# |Title|\n\n\n  * b', '# **|Title|**\n\n\n  * b'],
  ])('%s: %j gives %j', (mark, from, to) => {
    expect(shown(toggleMark(at(from), mark))).toBe(to);
  });

  it.each<[MarkName, string, string]>([
    ['bold', 'a ‖', 'a **‖**'],
    ['bold', 'a **‖**', 'a ‖'],
    ['italics', '***‖***', '**‖**'],
    ['bold', 'o‖ne two', '**o‖ne** two'],
    ['bold', '**one t‖wo**', 'one t‖wo'],
    // At the end of the marked words, the next ones go after the mark.
    ['bold', '**one‖** two', '**one**‖ two'],
    ['code', '`one‖`', '`one`‖'],
    ['italics', '**a**‖', '**a**_‖_'],
  ])('%s with a caret: %j gives %j', (mark, from, to) => {
    expect(shown(toggleMark(at(from), mark))).toBe(to);
  });

  it('never changes what shows, whatever is pressed on whatever is selected', () => {
    let seed = 11;
    const below = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * n);
    };
    const words = ['one', 'two', '(three)', 'a_b', 'don’t', 'x*y', '**bold it**', '*it*', '`co de`', '[li nk](https://x.y/a)', '\n\n', '- four', '5.', '!', '\\'];
    const visible = (text: string) => readInline(text).map((p) => p.chars.map((c) => c.char).join('')).join('').replace(/\s/g, '');
    const marks: MarkName[] = ['bold', 'italics', 'code'];
    let refused = 0;
    let presses = 0;
    for (let round = 0; round < 80; round += 1) {
      let edit: Edit = { text: Array.from({ length: 5 }, () => words[below(words.length)]).join(' '), from: 0, to: 0 };
      const was = visible(edit.text);
      for (let press = 0; press < 4; press += 1) {
        const from = below(edit.text.length);
        const next = { text: edit.text, from, to: from + 1 + below(edit.text.length - from) };
        if (!next.text.slice(next.from, next.to).trim()) continue;
        // Only marks, or an address: there are no words to press on.
        if (!readInline(next.text).some((p) => p.chars.some((c) => c.from < next.to && c.to > next.from && c.char.trim()))) continue;
        const result = toggleMark(next, marks[below(3)]);
        presses += 1;
        if (result.text === next.text) refused += 1;
        expect(visible(result.text), JSON.stringify([next, result])).toBe(was);
        edit = result;
      }
    }
    // A press that Markdown has no way to write does nothing. That is rare.
    expect(refused / presses).toBeLessThan(0.05);
  });

  it('gives plain words back on a second press', () => {
    const plain = 'one two, 3';
    for (let from = 0; from < plain.length; from += 1) {
      for (let to = from + 1; to <= plain.length; to += 1) {
        if (!plain.slice(from, to).trim()) continue;
        for (const mark of ['bold', 'italics', 'code'] as const) {
          expect(toggleMark(toggleMark({ text: plain, from, to }, mark), mark).text).toBe(plain);
        }
      }
    }
  });
});

describe('links', () => {
  it.each([
    ['See [the |notes|](https://x.y) now', 'See |the notes| now'],
    ['[a |b| c](https://q.r)', '|a b c|'],
    ['[a ‖b](https://q.r)', '|a b|'],
    ['[**a**](https://|q|.r)', null],
    ['a |b| [c](https://q.r)', null],
  ])('withoutLink on %j gives %j', (from, to) => {
    const result = withoutLink(at(from));
    expect(result && shown(result)).toBe(to);
  });

  it.each([
    ['See |it|', 'See [|it|](https://x.y)'],
    ['See ‖', 'See [|link|](https://x.y)'],
    ['‖', '[|link|](https://x.y)'],
    ['|a\n\nb|', '[|a](https://x.y)\n\n[b|](https://x.y)'],
    ['|a\\|', '[|a\\\\|](https://x.y)'],
    ['wow!|a|', 'wow\\![|a|](https://x.y)'],
    ['|a ] b|', '[|a \\] b|](https://x.y)'],
    ['|`x[1]`|', '[`|x[1]|`](https://x.y)'],
    ['**a |b| c**', '**a [|b|](https://x.y) c**'],
    ['**a |b** c|', '**a** [**|b** c|](https://x.y)'],
  ])('addLink on %j gives %j', (from, to) => {
    expect(shown(addLink(at(from), 'https://x.y'))).toBe(to);
  });
});
