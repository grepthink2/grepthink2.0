/** The Scrum Master step: what it requires, and that each answer is kept for the right person. */
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ScrumMasterTab from '../ScrumMasterTab';
import type { ScrumMasterEntry, TeamMember } from '../tsrsTypes';

const MEMBERS: TeamMember[] = ['Ada', 'Ben', 'Cai'].map((name) => ({
  id: `id-${name}`,
  name,
  role: 'member',
  isCurrentUser: name === 'Ben',
}));

const TICKETS = /^List user stories/;
const ASSESSMENT = /^Evidence of work completed/;
const NOTES = /^Additional notes/;

const onSubmit = vi.fn<(answers: Record<string, ScrumMasterEntry>) => void>();

/** Holds the answers, as the TSR form does, and submits what it holds. */
function Parent() {
  const [data, setData] = useState<Record<string, ScrumMasterEntry>>({});
  return (
    <ScrumMasterTab
      members={MEMBERS}
      data={data}
      onDataChange={setData}
      onBack={vi.fn()}
      onSubmit={() => onSubmit(data)}
    />
  );
}

/** The first box with this placeholder after the person's name on the page. */
function box(name: string, placeholder: RegExp): HTMLElement {
  const heading = screen.getByText(name);
  const after = screen
    .getAllByPlaceholderText(placeholder)
    .find((el) => heading.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (!after) throw new Error(`No such box after ${name}`);
  return after;
}

function write(name: string, placeholder: RegExp, value: string) {
  fireEvent.change(box(name, placeholder), { target: { value } });
}

/** Everyone's two required answers, each different. */
function writeRequired() {
  for (const { name } of MEMBERS) {
    write(name, TICKETS, `${name} tickets`);
    write(name, ASSESSMENT, `${name} assessment`);
  }
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

beforeEach(() => {
  onSubmit.mockReset();
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
});

describe('ScrumMasterTab', () => {
  it.each([
    ['Tickets', 'Ben', TICKETS, ''],
    ['Assessment', 'Cai', ASSESSMENT, ''],
    ['Assessment', 'Ada', ASSESSMENT, '  '],
  ])('sends nothing with one %s answer missing, and goes to it at once (%s)', (_, name, placeholder, blank) => {
    render(<Parent />);
    writeRequired();
    write(name, placeholder, blank);
    submit();

    expect(box(name, placeholder)).toHaveFocus();
    expect(vi.mocked(Element.prototype.scrollIntoView)).toHaveBeenCalledExactlyOnceWith({ block: 'center' });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps each answer with its own person and question, and lets the notes be empty', () => {
    render(<Parent />);
    writeRequired();
    write('Cai', NOTES, 'Cai notes');
    submit();

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      'id-Ada': { tickets: 'Ada tickets', assessment: 'Ada assessment' },
      'id-Ben': { tickets: 'Ben tickets', assessment: 'Ben assessment' },
      'id-Cai': { tickets: 'Cai tickets', assessment: 'Cai assessment', notes: 'Cai notes' },
    });
  });

  it('names each box after its question and its person', () => {
    render(<Parent />);
    for (const { name } of MEMBERS) {
      const who = name === 'Ben' ? 'Ben (You)' : name;
      expect(box(name, TICKETS)).toHaveAccessibleName(`Stories and Tickets Worked On ${who}`);
      expect(box(name, ASSESSMENT)).toHaveAccessibleName(`Performance Assessment & Evidence ${who}`);
      expect(box(name, ASSESSMENT)).toHaveAccessibleDescription(/^Include evidence such as pull request links/);
      expect(box(name, NOTES)).toHaveAccessibleName(`Notes/Comments (Optional) ${who}`);
    }
  });
});
