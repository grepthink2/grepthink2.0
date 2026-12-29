import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ApiError } from '@/lib/api/client';
import { changesOf } from '../../../model/changes';
import type { Block } from '../../../model/types';
import { checkin, draft115b, q, question } from '../../../model/__tests__/sample';
import { PublishDialogs, type PublishDialogsProps } from '../PublishDialogs';

function ask(rest: Partial<PublishDialogsProps> = {}) {
  const calls = {
    onClose: vi.fn(), onPublish: vi.fn(async () => {}), onDiscard: vi.fn(async () => {}), onRemove: vi.fn(),
  };
  const props: PublishDialogsProps = {
    ask: { kind: 'publish' }, use: 'final_review', title: 'Final review form', status: 'draft', blocks: draft115b(), changes: [],
    orderChanged: false, answers: { answered: 0, total: 12 }, answersByBlock: {}, unit: 'team', teamPageOn: true, ...calls, ...rest,
  };
  render(<MemoryRouter><PublishDialogs {...props} /></MemoryRouter>);
  return { ...props, user: userEvent.setup(), dialog: screen.getByRole('alertdialog') };
}

describe('publishing a description template', () => {
  it('says whom it is for from now, with what changed', () => {
    const published = [q({ id: 'a', question: 'Scope' })];
    const blocks = [q({ id: 'a', question: 'Scope of Work' })];
    const { dialog } = ask({
      use: 'project_description', title: '', status: 'changed', blocks, changes: changesOf(published, blocks, {}), answers: { answered: 0, total: 0 },
    });
    expect(dialog).toHaveTextContent('1 block reworded.');
    expect(dialog).toHaveTextContent('From now on, new projects in this class are described with this template. Projects that exist keep their description.');
    expect(dialog).not.toHaveTextContent(/answered|fill/);
  });
});

describe('publishing a review form', () => {
  it('says who fills it in and what students will read', () => {
    const { dialog } = ask();
    expect(dialog).toHaveAccessibleName('Publish “Final review form”?');
    expect(dialog).toHaveTextContent('From now on the Review TA, the Meeting TA and you fill it in, on the review page of each of the 12 teams.');
    expect(dialog).toHaveTextContent(/Students can read “How you’ll be reviewed” at once: \d+ questions?, with your notes\./);
  });

  it('says when students read nothing', () => {
    ask({ teamPageOn: false });
    expect(screen.getByRole('alertdialog')).toHaveTextContent('“Show to students” is off: they see nothing of it.');
  });

  it('says when no question has a note', () => {
    ask({ blocks: [q()], answers: { answered: 0, total: 0 } });
    expect(screen.getByRole('alertdialog')).toHaveTextContent('on each team’s review page');
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Students see nothing yet: no question has a note for the team.');
  });

  it('lists each change, with the teams that answered where it touches answers', () => {
    const published = [
      q({ id: 'a', question: 'Scope' }), { ...question(checkin(), 'c-hours'), id: 'n', question: 'Satisfaction', min: 1, max: 5 }, q({ id: 'c', question: 'AI tools' }),
    ] as Block[];
    const blocks = [q({ id: 'a', question: 'Project scope' }), { ...published[1], max: 10 }, q({ id: 'd', question: 'Risks' })] as Block[];
    const answers = { n: 4, c: 1 };
    const { dialog } = ask({
      status: 'changed', blocks, changes: changesOf(published, blocks, answers), answersByBlock: answers, answers: { answered: 5, total: 12 },
    });
    expect(dialog).toHaveAccessibleName('Publish your changes?');
    expect(dialog).toHaveTextContent('What 5 teams already answered is kept.');
    expect(dialog).toHaveTextContent('Project scope was “Scope”.');
    expect(dialog).toHaveTextContent(/Satisfaction changed\. 4 teams answered when it was 1 to 5/);
    expect(dialog).toHaveTextContent('Risks is new.');
    expect(dialog).toHaveTextContent('AI tools is removed. 1 team answered it.');
  });

  it('stays open and says why it could not be done', async () => {
    const { user, dialog } = ask({ onPublish: vi.fn().mockRejectedValue(new ApiError(500, 'Something went wrong here', '')) });
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await within(dialog).findByText('Something went wrong here')).toBeInTheDocument();
  });
});

describe('publishing an assignment’s form', () => {
  const assignment = { published: false, dates: 'Opens Mar 1, due Mar 8, no late window' };

  it('says who fills it in, with its dates and the way to them', () => {
    const { dialog } = ask({ use: 'assignment', blocks: checkin(), assignment, filledInBy: 'each_student', unit: 'student' });
    expect(dialog).toHaveTextContent('Each student fills it in. Opens Mar 1, due Mar 8, no late window.');
    expect(within(dialog).getByRole('link', { name: 'Change them in Modules' })).toBeInTheDocument();
  });

  it('says each team fills it in once, when the assignment is out already', () => {
    const { dialog } = ask({ use: 'assignment', blocks: checkin(), assignment: { ...assignment, published: true }, filledInBy: 'team' });
    expect(dialog).toHaveTextContent('Each team fills it in once, while the assignment is open.');
  });
});

it('asks before going back to the published form', async () => {
  const { user, dialog, onDiscard } = ask({ ask: { kind: 'discard' }, status: 'changed', orderChanged: true });
  expect(dialog).toHaveTextContent('The form goes back to what is published.');
  await user.click(within(dialog).getByRole('button', { name: 'Discard' }));
  expect(onDiscard).toHaveBeenCalledOnce();
});

it('asks before removing a question that has answers', async () => {
  const block = q({ id: 'a', question: 'Scope' });
  const { user, dialog, onRemove, onClose } = ask({ ask: { kind: 'remove', block }, answersByBlock: { a: 3 } });
  expect(dialog).toHaveAccessibleName('Remove “Scope”?');
  expect(dialog).toHaveTextContent('3 teams answered it. Their answers are kept');
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledOnce();
  await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
  expect(onRemove).toHaveBeenCalledWith(block);
});
