import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ApiFormStart } from '@/lib/api';
import type { Block } from '../../../model/types';
import { Start, type StartChoice } from '../Start';

const WORKSHEET: ApiFormStart = {
  id: 'worksheet', from: 'grepthink', title: 'Final review worksheet', about: 'The Review TA’s worksheet, as it is today',
  class_label: null, sections: 9, questions: 22, section_names: ['Demo', 'Product'],
};
const OWN: ApiFormStart = {
  id: 'f-1', from: 'own', title: 'My review', about: null, class_label: 'CSE 115B, Fall 2026', sections: 1, questions: 3, section_names: ['Sponsor'],
};
const BLANK: ApiFormStart = {
  id: 'blank', from: 'blank', title: 'Blank', about: 'Start with an empty form', class_label: null, sections: 0, questions: 0, section_names: [],
};
const OUTLINE = `Product
  - What did the team ship?
  - Does it hold up on a phone?
Code
  - How is it organized?
  - Is there one test per story?
Sponsor
  - What did the sponsor say?`;

function setup(props: Partial<Parameters<typeof Start>[0]> = {}) {
  const onPick = vi.fn<(start: StartChoice, title: string) => void>();
  render(<Start use="final_review" starts={[BLANK, OWN, WORKSHEET]} onPick={onPick} {...props} />);
  return { onPick, user: userEvent.setup() };
}

const paste = async (user: ReturnType<typeof userEvent.setup>, text = OUTLINE) => {
  await user.click(screen.getByRole('button', { name: 'Paste an outline' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Your outline' }), { target: { value: text } });
};

describe('Start', () => {
  it('has three groups, in order, and says what each entry holds', () => {
    setup();
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label')))
      .toEqual(['From GrepThink', 'Your earlier forms', 'From nothing']);
    const grepthink = screen.getByRole('region', { name: 'From GrepThink' });
    expect(grepthink).toHaveTextContent('The Review TA’s worksheet, as it is today. 9 sections, 22 questions.');
    expect(grepthink).toHaveTextContent('Demo · Product');
    const own = screen.getByRole('region', { name: 'Your earlier forms' });
    expect(within(own).getByRole('button', { name: 'My review, CSE 115B, Fall 2026' })).toBeInTheDocument();
    expect(own).toHaveTextContent('1 section, 3 questions.');
  });

  it('has no middle group when there is no earlier form', () => {
    setup({ starts: [WORKSHEET, BLANK] });
    expect(screen.queryByRole('region', { name: 'Your earlier forms' })).not.toBeInTheDocument();
  });

  it('says who sees it, by what the form is for', () => {
    const { rerender } = render(<Start use="final_review" starts={[]} onPick={vi.fn()} />);
    expect(screen.getByText(/Nobody else sees it until you publish/)).toBeInTheDocument();
    rerender(<Start use="assignment" starts={[]} onPick={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Start a custom form' })).toBeInTheDocument();
    expect(screen.getByText(/Students see it when the assignment opens/)).toBeInTheDocument();
  });

  it('picks a template, an own form or a blank one', async () => {
    const { onPick, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Final review worksheet' }));
    await user.click(screen.getByRole('button', { name: /^My review/ }));
    await user.click(screen.getByRole('button', { name: 'Blank' }));
    expect(onPick.mock.calls).toEqual([
      [{ from: 'template', id: 'worksheet' }, 'Final review worksheet'],
      [{ from: 'form', id: 'f-1' }, 'My review'],
      [{ from: 'blank' }, 'Untitled form'],
    ]);
  });

  it('picks nothing more while the form is made, and says why it could not be', async () => {
    const { onPick, user } = setup({ busy: true, error: 'You have a form already.' });
    await user.click(screen.getByRole('button', { name: 'Blank' }));
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByText('Starting the form…')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('You have a form already.');
  });

  it('reads a pasted outline, lets a line be read another way or left out, and starts with the blocks', async () => {
    const { onPick, user } = setup();
    await paste(user);
    expect(screen.getByText('Reads as 3 sections, 5 questions')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Read “How is it organized\?” as/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Short answer' }));
    await user.click(screen.getByRole('button', { name: /^Read “What did the team ship\?” as/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Leave out' }));
    expect(screen.getByText('Reads as 3 sections, 4 questions')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start with these' }));

    const [choice, title] = onPick.mock.calls[0];
    expect(title).toBe('Final review form');
    expect(choice.from).toBe('outline');
    const blocks = choice.blocks as Block[];
    expect(blocks.map((b) => [b.kind, 'title' in b ? b.title : 'question' in b ? b.question : ''])).toEqual([
      ['section', 'Product'], ['long_answer', 'Does it hold up on a phone?'],
      ['section', 'Code'], ['short_answer', 'How is it organized?'], ['long_answer', 'Is there one test per story?'],
      ['section', 'Sponsor'], ['long_answer', 'What did the sponsor say?'],
    ]);
    expect(new Set(blocks.map((b) => b.id)).size).toBe(7);
  });

  it('goes back from the outline, and starts nothing from an empty one', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Paste an outline' }));
    expect(screen.getByText('Reads as nothing yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start with these' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Blank' })).toBeInTheDocument();
  });

  it.each([
    [Array.from({ length: 61 }, (_, i) => `Question ${i}`).join('\n'), /A form can have 60 blocks, and this has 61/],
    ['a'.repeat(201), /1 line of more than 200 characters/],
  ])('refuses an outline the server would', async (text, words) => {
    const { user } = setup();
    await paste(user, text);
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start with these' })).toBeDisabled();
  });
});
