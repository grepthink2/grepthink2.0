/** The TSR form asks about each teammate by first name, and "you" about the person filling it in. */
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getProjectMembers: vi.fn(), getMyAssignmentTsrs: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/auth', () => ({ useUser: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));

import TSRS from '../TSRS';

beforeEach(() => {
  vi.resetAllMocks();
  api.getMyAssignmentTsrs.mockResolvedValue({ tsrs: [] });
  api.getProjectMembers.mockResolvedValue({
    members: [
      { user_id: 'me', email: 'me@ucsc.edu', first_name: 'Ada', project_role: 'member' },
      { user_id: 'u2', email: 'ben@ucsc.edu', first_name: 'Ben', project_role: 'member' },
      { user_id: 'u3', email: 'cai@ucsc.edu', first_name: null, project_role: 'member' },
      { user_id: 'u4', email: 'dee@ucsc.edu', first_name: ' ', project_role: 'member' },
    ],
  });
});

it('takes the names from the team', async () => {
  render(
    <MemoryRouter>
      <TSRS
        assignment={{ id: 'a1', name: 'TSR 1', dueDate: 'Oct 3', projectName: 'Kestrel', projectId: 'p1' }}
      />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }));

  expect(screen.getByText('What did you do well this week?')).toBeInTheDocument();
  expect(screen.getByText('What did Ben do well this week?')).toBeInTheDocument();
  expect(screen.getAllByText('What did this person do well this week?')).toHaveLength(2);
});
