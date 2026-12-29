import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { checkin, draft115b, q } from '../../../model/__tests__/sample';
import { Preview, type PreviewProps, type Viewer } from '../Preview';
import { StudentGuide } from '../StudentGuide';
import { TEAM } from './host';

const OTHER = { id: 'p-2', name: 'Driftwood', members: [{ user_id: 'z', name: 'Zed Moss' }] };

function preview(rest: Partial<PreviewProps> = {}) {
  const calls = { onTeam: vi.fn(), onTeamPage: vi.fn() };
  const blocks = rest.blocks ?? draft115b();
  const before = structuredClone(blocks);
  function Host() {
    const [viewer, setViewer] = useState<Viewer>(rest.viewer ?? 'review_ta');
    return (
      <Preview
        use="final_review"
        title="Final review form"
        form={{ published: false, teamPageOn: true, filledInBy: null }}
        team={TEAM}
        teams={[TEAM, OTHER]}
        people={TEAM.members}
        evidence={{}}
        {...calls}
        {...rest}
        blocks={blocks}
        viewer={viewer}
        onViewer={setViewer}
      />
    );
  }
  render(<MemoryRouter><Host /></MemoryRouter>);
  return { ...calls, user: userEvent.setup(), untouched: () => expect(blocks).toEqual(before) };
}
const as = (name: string) => screen.getByRole('radio', { name });

describe('Preview of a description template', () => {
  it('takes answers, and shows the description they make', async () => {
    const { user, untouched } = preview({
      use: 'project_description',
      blocks: [
        { id: 's', kind: 'section', title: 'Product', intro_md: 'What it is.' }, { id: 't', kind: 'text', body_md: 'Be brief.' },
        q({ id: 'a', question: 'Who is it for?', required: true }),
      ],
    });
    const made = screen.getByText('The description this makes').closest('.gt-card') as HTMLElement;
    expect(screen.getByText('Try it: this is a preview, and nothing you type here is saved.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Seen as' })).not.toBeInTheDocument();
    expect(made).toHaveTextContent('Answer a prompt to see it.');
    await user.type(screen.getByRole('textbox', { name: 'Who is it for?' }), 'Surfers');
    expect(within(made).getByRole('heading', { name: 'Product' })).toBeInTheDocument();
    expect(within(made).getByRole('heading', { name: 'Who is it for?' })).toBeInTheDocument();
    expect(made).toHaveTextContent('Surfers');
    expect(made).not.toHaveTextContent('Be brief.');
    untouched();
  });
});

describe('Preview', () => {
  it('is the Review TA’s paper; what is typed is not saved and changes nothing in the form', async () => {
    const { user, untouched } = preview();
    expect(as('Review TA')).toBeChecked();
    expect(screen.getByText('Try it: this is a preview, and nothing you type here is saved.')).toBeInTheDocument();
    const answer = screen.getAllByRole('textbox')[0];
    await user.type(answer, '4');
    expect(answer).toHaveValue('4');
    untouched();
  });

  it('is the Meeting TA’s, with the three columns of the scores that are theirs', async () => {
    const { user } = preview();
    const [first] = TEAM.members;
    expect(screen.queryByRole('textbox', { name: `Product, ${first.name}` })).not.toBeInTheDocument();
    await user.click(as('Meeting TA'));
    ['Product', 'Team', 'Scrum'].forEach((name) => {
      expect(screen.getByRole('textbox', { name: `${name}, ${first.name}` })).toBeInTheDocument();
    });
  });

  it('is what students read, built from the notes', async () => {
    const { user, onTeamPage } = preview({ blocks: [q({ question: 'Scope', team_note_md: 'Bring your **release plan**.' }), q({ id: 'b', question: 'Private' })] });
    await user.click(as('Student'));
    expect(screen.getByRole('heading', { name: 'How you’ll be reviewed' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Scope' })).toBeInTheDocument();
    expect(screen.getByText('release plan')).toBeInTheDocument();
    expect(screen.queryByText('Private')).not.toBeInTheDocument();
    expect(screen.getByText(/They never see guidelines, scores or answers\./)).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Show to students' }));
    expect(onTeamPage).toHaveBeenCalledWith(false);
  });

  it('says "Nothing here yet" to students with no note', () => {
    preview({ blocks: [q()], viewer: 'student' });
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
  });

  it('offers to show the page while it is off', async () => {
    const { user, onTeamPage } = preview({ viewer: 'student', form: { published: true, teamPageOn: false, filledInBy: null } });
    expect(screen.getByText('Students do not have this page')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show to students' }));
    expect(onTeamPage).toHaveBeenCalledWith(true);
  });

  it('is an assignment as the first of the team fills it in', () => {
    const [first, ...mates] = TEAM.members;
    preview({ use: 'assignment', blocks: checkin(), people: mates, form: { published: false, teamPageOn: true, filledInBy: 'each_student' } });
    expect(screen.getByText(`As ${first.name}, a student on Tidepool`)).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Review TA' })).not.toBeInTheDocument();
    expect(screen.queryByText(first.name)).not.toBeInTheDocument();
    expect(screen.getAllByText(mates[0].name).length).toBeGreaterThan(0);
  });

  it('is an assignment anyone on the team fills in for all of them', () => {
    preview({ use: 'assignment', blocks: checkin(), form: { published: false, teamPageOn: true, filledInBy: 'team' } });
    expect(screen.getByText('Anyone on Tidepool, once for the team')).toBeInTheDocument();
  });

  it('says what is missing in a class with no team', () => {
    preview({ team: null, teams: [], people: [] });
    expect(screen.getByText(/The class has no team yet, so what is asked for each team member is not here\./)).toBeInTheDocument();
  });
});

it('StudentGuide keeps the Sections, and leaves out the heading of an opening', () => {
  render(
    <StudentGuide
      teamLine="Tidepool"
      guide={{
        title: 'Final review form',
        sections: [
          { title: '', items: [{ question: 'Scope', note_md: 'One.' }] }, { title: 'Demo', items: [{ question: 'Walkthrough', note_md: 'Two.' }] },
        ],
      }}
    />,
  );
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['How you’ll be reviewed', 'Scope', 'Demo', 'Walkthrough']);
  expect(screen.getByText('Tidepool')).toBeInTheDocument();
});
