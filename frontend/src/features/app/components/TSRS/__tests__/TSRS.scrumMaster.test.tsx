/** The TSR form's Scrum Master step belongs to the TSR's scrum master, not today's holder of the role. */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getProjectMembers: vi.fn(), getMyAssignmentTsrs: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useUser: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));

import TSRS, { type TsrsAssignment } from '../TSRS';

const ASSIGNMENT: TsrsAssignment = {
  id: 'a1',
  name: 'TSR Week 1',
  dueDate: 'Oct 3, 2026 at 11:59 PM',
  projectName: 'Team Kestrel',
  projectId: 'p1',
};

function members(scrumMaster: string) {
  return {
    members: ['me', 'teammate'].map((id) => ({
      user_id: id,
      email: `${id}@ucsc.edu`,
      project_role: id === scrumMaster ? 'scrum master' : 'member',
    })),
  };
}

async function renderForm(scrumMasterId: string | null | undefined) {
  render(
    <MemoryRouter>
      <TSRS assignment={{ ...ASSIGNMENT, scrumMasterId }} />
    </MemoryRouter>,
  );
  await screen.findByRole('button', { name: 'Next' });
}

beforeEach(() => {
  vi.resetAllMocks();
  api.getMyAssignmentTsrs.mockResolvedValue({ tsrs: [] });
});

describe('TSRS Scrum Master step', () => {
  it("shows the step to the TSR's scrum master after they handed the role on", async () => {
    api.getProjectMembers.mockResolvedValue(members('teammate'));
    await renderForm('me');
    expect(screen.getByRole('button', { name: 'Scrum Master' })).toBeInTheDocument();
  });

  it("hides the step from today's scrum master on a TSR someone else ran", async () => {
    api.getProjectMembers.mockResolvedValue(members('me'));
    await renderForm('teammate');
    expect(screen.queryByRole('button', { name: 'Scrum Master' })).not.toBeInTheDocument();
  });

  it('hides the step when the TSR has no scrum master, even from the live scrum master', async () => {
    api.getProjectMembers.mockResolvedValue(members('me'));
    await renderForm(null);
    expect(screen.queryByRole('button', { name: 'Scrum Master' })).not.toBeInTheDocument();
  });

  it("follows the live role when an older backend names no TSR's scrum master", async () => {
    api.getProjectMembers.mockResolvedValue(members('me'));
    await renderForm(undefined);
    expect(screen.getByRole('button', { name: 'Scrum Master' })).toBeInTheDocument();
  });

  it("hides the step from a member when an older backend names no TSR's scrum master", async () => {
    api.getProjectMembers.mockResolvedValue(members('teammate'));
    await renderForm(undefined);
    expect(screen.queryByRole('button', { name: 'Scrum Master' })).not.toBeInTheDocument();
  });
});
