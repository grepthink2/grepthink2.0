import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { groups } from '../../../model/blocks';
import { checkin, draft115b, q } from '../../../model/__tests__/sample';
import { studentsLine } from '../facts';
import { FormFacts, type FormFactsProps } from '../FormFacts';
import { SectionsOutline } from '../SectionsOutline';
import { TEAM } from './host';

const SPARE = { id: 'p-2', name: 'Driftwood', members: TEAM.members.slice(0, 2) };

function facts(rest: Partial<FormFactsProps> = {}) {
  const calls = { onTeam: vi.fn(), onTeamPage: vi.fn(), onSeeStudents: vi.fn() };
  render(
    <FormFacts
      use="final_review"
      form={{ published: false, teamPageOn: true, filledInBy: null }}
      blocks={draft115b()}
      team={TEAM}
      teams={[SPARE, TEAM]}
      {...calls}
      {...rest}
    />,
  );
  return { ...calls, user: userEvent.setup() };
}

describe('SectionsOutline', () => {
  it('lists the Sections, and marks the one in view, an error, an edit and the open block', async () => {
    const onJump = vi.fn();
    render(
      <SectionsOutline
        groups={groups(draft115b())}
        current="s-code"
        onJump={onJump}
        errors={{ 'b-demo': 'Write the question' }}
        changes={[{ id: 'b-contrib-member', name: 'Contribution', change: 'edited', teams: 0 }]}
        openOwner="s-scope"
      />,
    );
    expect(screen.getAllByRole('button')).toHaveLength(9);
    expect(screen.getByRole('button', { name: 'Code 2 questions' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Demo 1 block to fix' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: 'Team edited' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scope a block here is open' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Sponsor/ }));
    expect(onJump).toHaveBeenCalledWith('s-sponsor');
  });
});

describe('FormFacts of a description template', () => {
  it('counts its prompts, with no team and no load', () => {
    facts({ use: 'project_description', blocks: [q({ id: 'a' }), q({ id: 'b', required: true }), { id: 't', kind: 'text', body_md: 'Hi' }], team: null, teams: [] });
    expect(screen.getByText('2 prompts, 1 required')).toBeInTheDocument();
    expect(screen.queryByText('Shown with')).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});

describe('FormFacts', () => {
  it('counts what the form and the scores ask of each role, for the team', () => {
    facts();
    expect(screen.getByText('Asked of each, for Tidepool')).toBeInTheDocument();
    const count = (role: string) => screen.getByText(role, { selector: 'dt' }).parentElement;
    expect(count('Meeting TA')).toHaveTextContent('Meeting TA 16 answers');
    expect(count('Review TA')).toHaveTextContent('Review TA 33 answers');
    expect(screen.getByText('↑ and ↓ go from block to block.')).toBeInTheDocument();
  });

  it('is shown with another team, and switches the students’ page', async () => {
    const { user, onTeam, onTeamPage, onSeeStudents } = facts();
    await user.click(screen.getByRole('button', { name: 'Team shown in the form: Tidepool' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Driftwood' }));
    expect(onTeam).toHaveBeenCalledWith('p-2');
    await user.click(screen.getByRole('switch', { name: 'Show to students' }));
    expect(onTeamPage).toHaveBeenCalledWith(false);
    await user.click(screen.getByRole('button', { name: 'See their page' }));
    expect(onSeeStudents).toHaveBeenCalled();
  });

  it('counts one respondent’s answers on an assignment', () => {
    facts({ use: 'assignment', blocks: checkin(), form: { published: false, teamPageOn: true, filledInBy: 'each_student' } });
    expect(screen.getByText('Asked of each student, on Tidepool').parentElement).toHaveTextContent('8 answers');
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('counts a team’s answers when it answers once', () => {
    facts({ use: 'assignment', blocks: checkin(), form: { published: false, teamPageOn: true, filledInBy: 'team' } });
    expect(screen.getByText('Asked of each team, for Tidepool').parentElement).toHaveTextContent('9 answers');
  });

  it('has nobody to show in a class with no team', () => {
    facts({ team: null, teams: [], teamsFailed: true });
    expect(screen.getByRole('button', { name: 'Team shown in the form: No team yet' })).toBeDisabled();
    expect(screen.getByText('The class’s teams could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText(/Asked of each/)).not.toBeInTheDocument();
  });

  it.each([
    [{ on: false, published: true, read: 2 }, 'Off for the whole form. Your 2 notes are kept.'],
    [{ on: false, published: true, read: 0 }, 'Off for the whole form.'],
    [{ on: true, published: true, read: 0 }, '“How you’ll be reviewed” is empty until you write a note for the team on a question.'],
    [{ on: true, published: false, read: 1 }, 'Once you publish, they read 1 question on “How you’ll be reviewed”: the one with a note for the team.'],
    [{ on: true, published: true, read: 3 }, 'They read 3 questions on “How you’ll be reviewed”: those with a note for the team.'],
  ])('says what students read: %o', (given, words) => {
    expect(studentsLine(given)).toBe(words);
  });
});
