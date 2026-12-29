import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { assignmentOpensAt, formatDeadline, formatInstant } from '@/lib/dateUtils';
import { datesLine } from '../dates';
import { Head, type HeadProps } from '../Head';

const ASSIGNMENT = { published: false, dates: 'Opens Mar 1, due Mar 8, no late window' };

function head(rest: Partial<HeadProps> = {}) {
  const calls = {
    onTitle: vi.fn(), onRetry: vi.fn(), onReload: vi.fn(), onView: vi.fn(), onPublish: vi.fn(), onDiscard: vi.fn(), onFilledInBy: vi.fn(),
  };
  const drawn = (more: Partial<HeadProps> = {}) => (
    <MemoryRouter>
      <Head
        use="final_review"
        title="Final review form"
        classLine="CSE 115B · Winter"
        status="draft"
        changesLine=""
        saving="saved"
        saveError={null}
        view="edit"
        {...calls}
        {...rest}
        {...more}
      />
    </MemoryRouter>
  );
  const view = render(drawn());
  return { ...calls, user: userEvent.setup(), again: (more: Partial<HeadProps>) => view.rerender(drawn(more)) };
}
const publish = (name = 'Publish') => screen.getByRole('button', { name });

describe('where the form stands', () => {
  it('shows the status with its Badge and line', () => {
    const { again } = head();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByText('Only you can see it.')).toBeInTheDocument();
    again({ status: 'published' });
    expect(screen.getByText('Published')).toBeInTheDocument();
    expect(screen.getByText('Your staff are using it.')).toBeInTheDocument();
    again({ status: 'changed', changesLine: '2 blocks added, 1 reworded' });
    expect(screen.getByText('Published, with changes')).toBeInTheDocument();
    expect(screen.getByText('2 blocks added, 1 reworded.')).toBeInTheDocument();
  });

  it('says what students have of an assignment’s form', () => {
    const { again } = head({ use: 'assignment', assignment: ASSIGNMENT });
    expect(screen.getByText('Students cannot see it.')).toBeInTheDocument();
    again({ status: 'published' });
    expect(screen.getByText('Students see it once the assignment is published.')).toBeInTheDocument();
    again({ status: 'published', assignment: { ...ASSIGNMENT, published: true } });
    expect(screen.getByText('Students have it while the assignment is open.')).toBeInTheDocument();
  });

  it('says Saving…, Saved, Not saved, and offers to try a failed save again', async () => {
    const { user, onRetry, again } = head({ saving: 'saving' });
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    again({ saving: 'failed', saveError: 'GrepThink could not be reached.' });
    expect(screen.getByRole('status')).toHaveTextContent('Not saved');
    expect(screen.getByRole('alert')).toHaveTextContent('GrepThink could not be reached. Nothing you typed is lost');
    await user.click(publish('Try again'));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('says to reload a stale draft, and neither publishes nor discards it', async () => {
    const { user, onReload } = head({ saving: 'stale', status: 'changed' });
    expect(screen.getByRole('alert')).toHaveTextContent('This form was changed somewhere else');
    expect(publish('Publish changes')).toBeDisabled();
    expect(publish('Discard changes')).toBeDisabled();
    await user.click(publish('Reload the form'));
    expect(onReload).toHaveBeenCalledOnce();
  });
});

describe('what can be done with it', () => {
  it('renames the form in place, and gives focus back', async () => {
    function Named() {
      const [title, onTitle] = useState('Final review form');
      const nothing = () => {};
      return (
        <Head
          use="final_review" title={title} onTitle={onTitle} classLine="" status="draft" changesLine="" saving="saved" saveError={null}
          onRetry={nothing} onReload={nothing} view="edit" onView={nothing} onPublish={nothing} onDiscard={nothing}
        />
      );
    }
    const user = userEvent.setup();
    render(<Named />);
    await user.click(screen.getByRole('button', { name: 'Rename the form' }));
    const input = screen.getByRole('textbox', { name: 'Form title' });
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, 'Sponsor review{Enter}');
    expect(screen.getByRole('heading', { name: /^Sponsor review/ })).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Rename the form' })).toHaveFocus());
  });

  it('has nothing to publish while published with no change, and says "Publish changes" with some', async () => {
    const { user, onPublish, onDiscard, again } = head({ status: 'published' });
    expect(publish()).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Discard changes' })).not.toBeInTheDocument();
    again({ status: 'changed' });
    await user.click(publish('Publish changes'));
    await user.click(publish('Discard changes'));
    expect(onPublish).toHaveBeenCalledOnce();
    expect(onDiscard).toHaveBeenCalledOnce();
  });

  it('gives the form’s name focus once it is published', () => {
    const { again } = head();
    again({ status: 'published', settled: 1 });
    expect(screen.getByRole('heading', { name: /^Final review form/ })).toHaveFocus();
  });

  it('asks who fills in an assignment, until it is published, and leads to its dates in Modules', () => {
    const { again } = head({ use: 'assignment', assignment: ASSIGNMENT, filledInBy: 'team' });
    expect(screen.getByRole('button', { name: /Filled in by/ })).toBeEnabled();
    expect(screen.getByText(/Each team, once/)).toBeInTheDocument();
    expect(screen.getByText(/Opens Mar 1, due Mar 8/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change them in Modules' })).toHaveAttribute('href', '/app/modules');
    again({ status: 'published' });
    expect(screen.getByRole('button', { name: /Filled in by/ })).toBeDisabled();
    // The assignment is still to be published.
    expect(publish()).toBeEnabled();
    again({ status: 'published', assignment: { ...ASSIGNMENT, published: true } });
    expect(publish()).toBeDisabled();
  });
});

describe('datesLine', () => {
  const dates = { open_date: '2027-03-01', close_date: '2027-03-08', due_at: '2027-03-09T08:00:00Z' };

  it('says when it opens in the school’s zone, when it is due, and its late window', () => {
    const zone = 'Etc/GMT+8';
    const opens = formatInstant(assignmentOpensAt(dates, zone) as Date);
    expect(datesLine(dates, zone)).toBe(`Opens ${opens}, due ${formatDeadline(dates)}, no late window`);
    const late = '2027-03-11T08:00:00Z';
    expect(datesLine({ ...dates, open_date: '', accept_until: late }, zone))
      .toBe(`No opening date, due ${formatDeadline(dates)}, late work until ${formatInstant(late)}`);
  });
});
