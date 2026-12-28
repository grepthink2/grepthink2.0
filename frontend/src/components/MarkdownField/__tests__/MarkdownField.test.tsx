import { createRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MarkdownField, { LINK_ERROR, type MarkdownFieldProps } from '../MarkdownField';

function Controlled({ initial = '', ...props }: { initial?: string } & Partial<MarkdownFieldProps>) {
  const [value, setValue] = useState(initial);
  return <MarkdownField label="Question" {...props} value={value} onChange={setValue} />;
}

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Question' });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const selected = () => box().value.slice(box().selectionStart, box().selectionEnd);

/** Renders the text with the part between the bars selected: 'a |b| c'. */
function show(marked: string) {
  const [before, inside, after] = marked.split('|');
  render(<Controlled initial={before + inside + after} />);
  box().focus();
  box().setSelectionRange(before.length, before.length + inside.length);
}

afterEach(() => vi.restoreAllMocks());

describe('MarkdownField marks', () => {
  it('wraps the selection in a mark, and keeps it selected', async () => {
    show('Write |one test| today');
    await press('Bold');
    expect(box()).toHaveValue('Write **one test** today');
    expect(selected()).toBe('one test');
    expect(box()).toHaveFocus();
  });

  it.each(['Bold', 'Italics', 'Code'])('takes %s off when pressed again on the same words', async (name) => {
    show('Write |one test| today');
    await press(name);
    expect(box()).not.toHaveValue('Write one test today');
    await press(name);
    expect(box()).toHaveValue('Write one test today');
    expect(selected()).toBe('one test');
  });

  it.each([
    // The marks are in the selection.
    ['Bold', 'a |**b**| c', 'a b c', 'b'],
    ['Italics', '|*b*|', 'b', 'b'],
    ['Code', '|`b`|', 'b', 'b'],
    // The other mark is there too, on either side of this one.
    ['Italics', '**|b|**', '***b***', 'b'],
    ['Bold', '*|b|*', '***b***', 'b'],
    ['Italics', '***|b|***', '**b**', 'b'],
    ['Bold', '***|b|***', '*b*', 'b'],
    ['Bold', '**`|b|`**', '`b`', 'b'],
    ['Bold', '**[|b|](https://x.y)**', '[b](https://x.y)', 'b'],
    // Two marks are not one around both.
    ['Italics', '|**a** and **b**|', '***a** and **b***', 'a** and **b'],
    // Written with underscores.
    ['Italics', '_|b|_', 'b', 'b'],
    ['Bold', '__|b|__', 'b', 'b'],
    ['Italics', '__|b|__', '__*b*__', 'b'],
  ])('%s on %s gives %s', async (name, from, to, still) => {
    show(from);
    await press(name);
    expect(box()).toHaveValue(to);
    expect(selected()).toBe(still);
  });

  it('puts a mark around inline code, where inside it would only be characters', async () => {
    show('run `|npm test|` now');
    await press('Bold');
    expect(box()).toHaveValue('run **`npm test`** now');
    expect(selected()).toBe('npm test');
  });

  it('leaves the spaces at the ends of a selection out of the mark', async () => {
    show('Write| one test |today');
    await press('Bold');
    expect(box()).toHaveValue('Write **one test** today');
  });

  it('with nothing selected, opens an empty mark to type in, and closes it again', async () => {
    show('a ||');
    await press('Bold');
    expect(box()).toHaveValue('a ****');
    expect(box().selectionStart).toBe(4);
    await press('Bold');
    expect(box()).toHaveValue('a ');
  });

  it.each([['b', '**'], ['i', '*'], ['e', '`']])('Ctrl+%s and Meta+%s apply the mark', (key, mark) => {
    show('|one|');
    fireEvent.keyDown(box(), { key, ctrlKey: true });
    expect(box()).toHaveValue(`${mark}one${mark}`);
    fireEvent.keyDown(box(), { key, metaKey: true });
    expect(box()).toHaveValue('one');
    // Alt or Shift makes it another chord, the browser's or the keyboard's.
    fireEvent.keyDown(box(), { key, ctrlKey: true, altKey: true });
    fireEvent.keyDown(box(), { key, ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(box(), { key });
    expect(box()).toHaveValue('one');
  });

  it('types the change over what differs, so that undo takes it back', async () => {
    // jsdom has no execCommand; this one types as a browser does.
    const typed = vi.fn((_: string, __: boolean, text: string) => {
      const el = box();
      const { selectionStart: from, selectionEnd: to } = el;
      fireEvent.change(el, { target: { value: el.value.slice(0, from) + text + el.value.slice(to) } });
      return true;
    });
    Object.assign(document, { execCommand: typed });
    try {
      show('a |one| b');
      await press('Bold');
      expect(typed).toHaveBeenCalledExactlyOnceWith('insertText', false, '**one**');
      expect(box()).toHaveValue('a **one** b');
      expect(selected()).toBe('one');
    } finally {
      Reflect.deleteProperty(document, 'execCommand');
    }
  });

  it('sets the selection before the next key can land', async () => {
    show('|one|');
    await userEvent.keyboard('{Control>}b{/Control}two');
    expect(box()).toHaveValue('**two**');
  });

  it('takes Cmd alone on a Mac, where Ctrl with these letters moves the caret', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    show('|one|');
    expect(fireEvent.keyDown(box(), { key: 'b', ctrlKey: true })).toBe(true);
    expect(box()).toHaveValue('one');
    fireEvent.keyDown(box(), { key: 'b', metaKey: true });
    expect(box()).toHaveValue('**one**');
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-keyshortcuts', 'Meta+B');
  });

  it('names the marks as a group, and each shortcut as the device has it', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    const { unmount } = render(<Controlled />);
    const group = screen.getByRole('group', { name: 'Marks for Question' });
    expect(within(group).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Bold', 'Italics', 'Code', 'Link']);
    expect(within(group).getByText('Bold ⌘B')).toBeInTheDocument();
    unmount();
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
    render(<Controlled />);
    expect(screen.getByText('Link Ctrl K')).toBeInTheDocument();
  });

  it('keeps the selection when a button is pressed: the press never takes the focus', () => {
    show('|one|');
    for (const button of within(screen.getByRole('group')).getAllByRole('button')) {
      expect(fireEvent.mouseDown(button)).toBe(false);
    }
  });
});

describe('MarkdownField links', () => {
  const address = () => screen.getByRole('textbox', { name: 'Address' });

  it('Ctrl+K opens the link popover with focus in Address, and nothing else hears the chord', () => {
    show('|one|');
    expect(fireEvent.keyDown(box(), { key: 'k', ctrlKey: true })).toBe(false);
    expect(screen.getByRole('dialog', { name: 'Add a link' })).toBeInTheDocument();
    expect(address()).toHaveFocus();
  });

  it('adds a link over the selection', async () => {
    show('See |the notes| first');
    await press('Link');
    await userEvent.type(address(), ' https://example.edu/a ');
    await press('Add link');
    expect(box()).toHaveValue('See [the notes](https://example.edu/a) first');
    expect(selected()).toBe('the notes');
    expect(box()).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('adds a link over the word "link" when nothing is selected, on Enter, without sending the form', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(<form onSubmit={onSubmit}><Controlled initial="See " /></form>);
    box().focus();
    box().setSelectionRange(4, 4);
    await press('Link');
    await userEvent.type(address(), 'https://example.edu{Enter}');
    expect(box()).toHaveValue('See [link](https://example.edu)');
    expect(selected()).toBe('link');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('takes the link off when pressed again on the same words', async () => {
    show('See [|the notes|](https://example.edu/a_(b)) first');
    await press('Link');
    expect(box()).toHaveValue('See the notes first');
    expect(selected()).toBe('the notes');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps an address or words with brackets one link', async () => {
    show('|item [2]|');
    await press('Link');
    fireEvent.change(address(), { target: { value: 'https://x.y/a)b' } });
    await press('Add link');
    expect(box()).toHaveValue('[item [2]](https://x.y/a%29b)');
    expect(screen.getByRole('link', { name: 'item [2]' })).toHaveAttribute('href', 'https://x.y/a%29b');
  });

  it.each(['example.edu', 'javascript:alert(1)', 'ftp://x.y', '', 'https://', 'https://a b.c'])('refuses the address %j with LINK_ERROR', async (typed) => {
    show('|one|');
    await press('Link');
    fireEvent.change(address(), { target: { value: typed } });
    await press('Add link');
    expect(address()).toHaveAccessibleDescription(LINK_ERROR);
    expect(address()).toHaveAttribute('aria-invalid', 'true');
    expect(box()).toHaveValue('one');
    // The next key takes the error back.
    fireEvent.change(address(), { target: { value: 'https://x.y' } });
    expect(address()).not.toHaveAttribute('aria-invalid');
  });

  it('gives the focus and the selection back on Esc, and opens empty the next time', async () => {
    show('a |one| b');
    await press('Link');
    await userEvent.type(address(), 'nope{Enter}{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(box()).toHaveFocus();
    expect(selected()).toBe('one');
    await press('Link');
    expect(address()).toHaveValue('');
    expect(address()).not.toHaveAttribute('aria-invalid');
  });
});

describe('MarkdownField reading and field', () => {
  it('shows no reading for plain text, and one once there is a mark', () => {
    render(<Controlled initial="Plain, 3 * 4" />);
    expect(screen.queryByRole('group', { name: 'Reads as' })).toBeNull();
    fireEvent.change(box(), { target: { value: '# Say **why**' } });
    const reading = screen.getByRole('group', { name: 'Reads as' });
    expect(reading.querySelector('strong')).toHaveTextContent('why');
    expect(reading).toHaveTextContent('# Say why');
    expect(reading.querySelector('h1')).toBeNull();
  });

  it('shows the count once the text is over 80% of maxLength, and never cuts it', () => {
    const { container } = render(<Controlled initial={'x'.repeat(8)} maxLength={10} />);
    const count = () => container.querySelector('.gt-field__count');
    expect(count()).toBeNull();
    fireEvent.change(box(), { target: { value: 'x'.repeat(9) } });
    expect(count()).toHaveTextContent('9 / 10');
    fireEvent.change(box(), { target: { value: 'x'.repeat(12) } });
    expect(box()).toHaveValue('x'.repeat(12));
    expect(box()).toHaveAttribute('aria-invalid', 'true');
    expect(box()).not.toHaveAttribute('maxlength');
  });

  it('limits to 2000 characters, two rows, by default', () => {
    const { container } = render(<Controlled initial={'x'.repeat(1601)} />);
    expect(container.querySelector('.gt-field__count')).toHaveTextContent('1601 / 2000');
    expect(box()).toHaveAttribute('rows', '2');
  });

  it('passes label, helperText, placeholder and error to its Textarea', () => {
    const { rerender } = render(<Controlled helperText="Your team reads this." placeholder="Ask one thing" />);
    expect(box()).toHaveAccessibleDescription('Your team reads this.');
    expect(box()).toHaveAttribute('placeholder', 'Ask one thing');
    rerender(<Controlled helperText="Your team reads this." error="Write a question." />);
    expect(box()).toHaveAccessibleDescription('Write a question.');
    expect(box()).toHaveAttribute('aria-invalid', 'true');
  });

  it('hands its textarea to textareaRef, an object or a function', () => {
    const ref = createRef<HTMLTextAreaElement>();
    const { unmount } = render(<Controlled textareaRef={ref} />);
    expect(ref.current).toBe(box());
    unmount();
    expect(ref.current).toBeNull();
    const fn = vi.fn();
    render(<Controlled textareaRef={fn} />);
    expect(fn).toHaveBeenCalledWith(box());
  });
});
