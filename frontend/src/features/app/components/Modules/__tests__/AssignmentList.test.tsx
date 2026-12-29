import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import AssignmentList, { type Assignment } from '../AssignmentList';
import type { TsrStats } from '../submissionStats';

function stats(
  teamsTotal: number,
  teamsComplete: number,
  teamsPartial: number,
  studentsTotal: number,
  studentsSubmitted: number,
): TsrStats {
  return { teamsTotal, teamsComplete, teamsPartial, studentsTotal, studentsSubmitted };
}

function row(overrides: Partial<Assignment>): Assignment {
  return {
    id: overrides.title ?? 'row',
    title: 'TSR',
    dueDate: 'Oct 12, 2026',
    openDate: '2026-10-06 00:00',
    dueDatetime: '2026-10-12 23:59',
    submitted: 0,
    total: 0,
    status: 'closed',
    assignmentType: 'tsr',
    ...overrides,
  };
}

/** The header's totals come from the latest row, so this one sets them to 22 teams and 103 students. */
const latest = row({ title: 'TSR 8', dueDatetime: '2026-11-30 23:59', tsrStats: stats(22, 13, 8, 103, 90) });

function cellOf(title: string): HTMLElement {
  const tr = screen.getByText(title).closest('tr');
  if (!tr) throw new Error(`no row for ${title}`);
  return tr.querySelector('.assignment-list__td-submissions') as HTMLElement;
}

function segments(cell: HTMLElement): string[] {
  return Array.from(cell.querySelectorAll<HTMLElement>('[class*="tsr-submissions__segment--"]'), (el) => {
    const modifier = /tsr-submissions__segment--(\w+)/.exec(el.className)?.[1];
    return `${modifier} ${el.style.flexGrow}`;
  });
}

describe('AssignmentList TSR submissions', () => {
  it("shows the latest TSR's totals once, in the header", () => {
    render(
      <AssignmentList
        assignments={[row({ title: 'TSR 1', dueDatetime: '2026-10-05 23:59', tsrStats: stats(21, 11, 9, 101, 84) }), latest]}
      />,
    );
    expect(screen.getAllByText('TSRs: 22 teams · 103 students')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'About the TSR totals' })).toBeInTheDocument();
  });

  it('prints complete and partial teams and the students who submitted, and labels the bar with every total', () => {
    render(<AssignmentList assignments={[row({ title: 'TSR 5', tsrStats: stats(22, 11, 10, 103, 88) }), latest]} />);
    const cell = cellOf('TSR 5');
    expect(cell).toHaveTextContent('11 complete');
    expect(cell).toHaveTextContent('10 partial');
    expect(cell).not.toHaveTextContent('of 22 teams');
    expect(cell).toHaveTextContent('88 students (85%)');
    const bar = screen.getByRole('img', {
      name: '11 of 22 teams complete, 10 partial, 1 with no submissions; 88 of 103 students submitted',
    });
    expect(cell).toContainElement(bar);
    expect(segments(cell)).toEqual(['complete 11', 'partial 10', 'none 1']);
    cell.querySelectorAll('.tsr-submissions__swatch').forEach((swatch) => {
      expect(swatch).toHaveAttribute('aria-hidden', 'true');
    });
  });

  it('gives a row its own totals where they differ from the header', () => {
    render(
      <AssignmentList
        assignments={[
          row({ title: 'TSR 1', dueDatetime: '2026-10-05 23:59', tsrStats: stats(21, 11, 9, 101, 84) }),
          row({ title: 'TSR 2', dueDatetime: '2026-10-12 23:59', tsrStats: stats(22, 10, 11, 102, 80) }),
          latest,
        ]}
      />,
    );
    const first = cellOf('TSR 1');
    expect(first).toHaveTextContent('of 21 teams');
    expect(first).toHaveTextContent('84 of 101 students (83%)');
    const second = cellOf('TSR 2');
    expect(second).not.toHaveTextContent('of 22 teams');
    expect(second).toHaveTextContent('80 of 102 students (78%)');
  });

  it('draws one solid segment when every team is complete', () => {
    render(<AssignmentList assignments={[row({ title: 'TSR 3', tsrStats: stats(22, 22, 0, 103, 103) }), latest]} />);
    expect(segments(cellOf('TSR 3'))).toEqual(['complete 22']);
  });

  it('says No submissions yet over a grey bar, and — without teams or stats', () => {
    render(
      <AssignmentList
        assignments={[
          row({ title: 'TSR 9', tsrStats: stats(22, 0, 0, 103, 0) }),
          row({ title: 'TSR 10', tsrStats: stats(0, 0, 0, 0, 0) }),
          row({ title: 'TSR 11' }),
          latest,
        ]}
      />,
    );
    const empty = cellOf('TSR 9');
    expect(empty).toHaveTextContent('No submissions yet');
    expect(segments(empty)).toEqual(['none 22']);
    expect(empty.querySelector('.tsr-submissions__students')).toBeNull();
    expect(cellOf('TSR 10')).toHaveTextContent(/^—$/);
    expect(cellOf('TSR 11')).toHaveTextContent(/^—$/);
  });

  it('leaves the header line out when no TSR counts a team', () => {
    render(<AssignmentList assignments={[row({ title: 'TSR 10', tsrStats: stats(0, 0, 0, 0, 0) }), row({ title: 'TSR 11' })]} />);
    expect(screen.queryByText(/^TSRs:/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'About the TSR totals' })).toBeNull();
  });

  it('keeps feedback rows as they were', () => {
    render(<AssignmentList assignments={[row({ title: 'Feedback', assignmentType: 'feedback', submitted: 3, total: 10 }), latest]} />);
    const cell = cellOf('Feedback');
    expect(cell).toHaveTextContent('3/10');
    expect(cell).toHaveTextContent('(30%)');
    expect(cell.querySelector<HTMLElement>('.gt-progress__fill')?.style.width).toBe('30%');
    expect(cell.querySelector('.tsr-submissions')).toBeNull();
  });

  it('wraps the counts rather than overflowing a narrow card', () => {
    render(<AssignmentList assignments={[latest]} />);
    expect(cssRules('.tsr-submissions__counts').map((r) => r.getPropertyValue('flex-wrap'))).toContain('wrap');
  });
});

describe('AssignmentList opening a row', () => {
  const answered = row({ title: 'TSR 3', hasTsrResponses: true, tsrStats: stats(22, 11, 10, 103, 88) });
  const feedback = row({ title: 'Feedback 1', assignmentType: 'feedback', hasFeedbackResponses: true, submitted: 3, total: 10 });

  it("opens a TSR's responses from its title button, not from the rest of the row", () => {
    const onViewTsr = vi.fn();
    const onEdit = vi.fn();
    render(<AssignmentList assignments={[answered]} onViewTsr={onViewTsr} onEdit={onEdit} />);

    fireEvent.click(cellOf('TSR 3'));
    fireEvent.click(screen.getByText('Oct 12, 2026'));
    expect(onViewTsr).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'TSR 3' }));
    expect(onViewTsr).toHaveBeenCalledWith(answered);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledWith(answered);
    expect(onViewTsr).toHaveBeenCalledTimes(1);
  });

  it("opens a feedback form's responses from its title button", () => {
    const onViewFeedback = vi.fn();
    render(<AssignmentList assignments={[feedback]} onViewFeedback={onViewFeedback} />);

    fireEvent.click(cellOf('Feedback 1'));
    expect(onViewFeedback).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Feedback 1' }));
    expect(onViewFeedback).toHaveBeenCalledWith(feedback);
  });
});

describe('AssignmentList, what moves', () => {
  let motion: ReturnType<typeof stubMotion>;
  afterEach(() => motion.restore());
  const list = (...rows: Assignment[]) => <AssignmentList assignments={rows} />;
  const one = row({ title: 'TSR 1' });
  const two = row({ title: 'TSR 2' });
  const three = row({ title: 'TSR 3' });
  const titles = () => Array.from(document.querySelectorAll('.assignment-list__td-title'), (cell) => cell.textContent);
  const rowOf = (title: string) => screen.getByText(title).closest('tr');

  it('keeps a deleted row in its place, inert, until it has faded', async () => {
    motion = stubMotion();
    const { rerender } = render(list(one, two, three));
    rerender(list(one, three));
    expect(titles()).toEqual(['TSR 1', 'TSR 2', 'TSR 3']);
    expect(rowOf('TSR 2')).toHaveAttribute('inert');
    expect(document.querySelector('.assignment-list__count-badge')).toHaveTextContent('2');
    await motion.finish();
    expect(titles()).toEqual(['TSR 1', 'TSR 3']);
  });

  it('glides the rows under one that has gone, or that came, from where they were', async () => {
    motion = stubMotion();
    // Every row is 40px tall.
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function boxOf(this: Element) {
      return new DOMRect(0, this instanceof HTMLTableRowElement ? this.sectionRowIndex * 40 : 0, 300, 40);
    });
    const drawn = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    const glides = () => motion.played.map(({ el, frames }) => [el.querySelector('td')?.textContent, frames[0]?.translate]);
    const { rerender } = render(list(one, two, three));
    rerender(list(one, three));
    expect(glides()).toEqual([]);
    await motion.finish();
    expect(glides()).toEqual([['TSR 3', '0px 40px']]);
    rerender(list(one, two, three));
    expect(glides().slice(1)).toEqual([['TSR 3', '0px -40px']]);
    box.mockRestore();
    drawn.mockRestore();
  });

  it('fades in a new row only, and once', () => {
    motion = stubMotion();
    const { rerender } = render(list(one, three));
    expect(rowOf('TSR 1')).not.toHaveClass('assignment-list__row--added');
    rerender(list(one, two, three));
    expect(titles()).toEqual(['TSR 1', 'TSR 2', 'TSR 3']);
    expect(rowOf('TSR 2')).toHaveClass('assignment-list__row--added');
    expect(rowOf('TSR 3')).not.toHaveClass('assignment-list__row--added');
    // jsdom has no AnimationEvent, so React listens for the prefixed name.
    fireEvent(rowOf('TSR 2') as HTMLElement, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(rowOf('TSR 2')).not.toHaveClass('assignment-list__row--added');
  });

  it('draws each bar once its row is in, and again only for a new value of its own', async () => {
    motion = stubMotion();
    const feedback = (submitted: number) => row({ title: 'Feedback', assignmentType: 'feedback', submitted, total: 10 });
    const tsr = row({ title: 'TSR 5', tsrStats: stats(22, 11, 10, 103, 88) });
    const { rerender } = render(list(feedback(3), tsr));
    const fill = cellOf('Feedback').querySelector('.gt-progress__fill') as HTMLElement;
    const bar = cellOf('TSR 5').querySelector('.tsr-submissions__bar') as HTMLElement;
    expect(bar.style.clipPath).toMatch(/100%/);
    expect(motion.played).toHaveLength(0);

    await motion.finish();
    expect(bar.style.clipPath).toBe('');
    const draws = () => motion.played.map(({ el, frames }) => [el, frames[0], frames[1]]);
    expect(draws()).toEqual(expect.arrayContaining([
      [fill, { width: '0%' }, { width: '30%' }],
      [bar, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }],
    ]));
    expect(motion.played).toHaveLength(2);

    rerender(list(feedback(3), tsr));
    expect(motion.played).toHaveLength(2);
    rerender(list(feedback(5), tsr));
    expect(draws()[2]).toEqual([fill, { width: '30%' }, { width: '50%' }]);
    expect(motion.played).toHaveLength(3);
  });

  it('has the bars there from the start under reduced motion', () => {
    motion = stubMotion({ reduced: true });
    render(list(row({ title: 'TSR 5', tsrStats: stats(22, 11, 10, 103, 88) })));
    expect((cellOf('TSR 5').querySelector('.tsr-submissions__bar') as HTMLElement).style.clipPath).toBe('');
    expect(motion.played).toHaveLength(0);
  });
});

describe('AssignmentList, a custom form', () => {
  const custom = (rest: Partial<Assignment> = {}) => row({
    id: 'cf', title: 'Sponsor check-in', assignmentType: 'custom', status: 'active', submitted: 18, total: 41,
    form: { status: 'published', hasChanges: false, byTeam: false },
    // What only a TSR has: a custom row draws none of it.
    hasTsrResponses: true, tsrStats: stats(22, 11, 10, 103, 88), ...rest,
  });
  const show = (assignment: Assignment) => {
    const onViewTsr = vi.fn();
    render(<MemoryRouter><AssignmentList assignments={[assignment]} onViewTsr={onViewTsr} /></MemoryRouter>);
    return screen.getByText(assignment.title).closest('tr') as HTMLElement;
  };

  it('shows its form’s state, "Edit form", and "Responses" with its own count', () => {
    const tr = show(custom());
    expect(tr).toHaveTextContent('Custom form');
    expect(tr).toHaveTextContent('Published');
    expect(within(tr).getByRole('link', { name: 'Edit form' })).toHaveAttribute('href', '/app/forms/assignment/cf');
    expect(within(tr).getByRole('link', { name: 'Responses' })).toHaveAttribute('href', '/app/modules/custom/cf');
    expect(cellOf('Sponsor check-in')).toHaveTextContent('18 of 41 students');
    expect(tr.querySelector('.tsr-submissions')).toBeNull();
    expect(within(tr).queryByRole('button', { name: 'Sponsor check-in' })).toBeNull();
  });

  it('counts teams when it is filled in one per team', () => {
    show(custom({ submitted: 3, total: 12, form: { status: 'published', hasChanges: false, byTeam: true } }));
    expect(cellOf('Sponsor check-in')).toHaveTextContent('3 of 12 teams');
  });

  it.each([
    [{ status: 'none', hasChanges: false, byTeam: false }, 'No form yet'],
    [{ status: 'draft', hasChanges: false, byTeam: false }, 'Draft'],
    [{ status: 'published', hasChanges: true, byTeam: false }, 'Published, with changes'],
  ] as const)('a draft assignment names where its form stands (%o) and has no responses to open', (form, words) => {
    const tr = show(custom({ status: 'draft', submitted: 0, form }));
    expect(tr.querySelector('.assignment-list__kind')).toHaveTextContent(words);
    expect(within(tr).queryByRole('link', { name: 'Responses' })).toBeNull();
    expect(within(tr).getByRole('link', { name: 'Edit form' })).toBeInTheDocument();
  });

  it('back to a draft after students answered, its responses still open', () => {
    const tr = show(custom({ status: 'draft' }));
    expect(within(tr).getByRole('link', { name: 'Responses' })).toBeInTheDocument();
  });

  it('a type this client does not know shows its title and date, and opens nothing', () => {
    const tr = show(custom({ title: 'Quiz 1', assignmentType: 'quiz', form: undefined }));
    expect(tr).toHaveTextContent('Oct 12, 2026');
    expect(within(tr).queryByRole('button')).toBeNull();
    expect(within(tr).queryByRole('link')).toBeNull();
    expect(tr.querySelector('.tsr-submissions')).toBeNull();
  });
});
