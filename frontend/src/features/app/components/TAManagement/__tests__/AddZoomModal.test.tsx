import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';

const api = vi.hoisted(() => ({ updateProjectMeetingSlot: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

import AddZoomModal from '../AddZoomModal';
import type { TeamMeetingItem } from '../taTypes';

const LINK_ERROR = 'Enter the full link, like https://ucsc.zoom.us/j/…';

const TEAM: TeamMeetingItem = {
  projectId: 'p1',
  teamName: 'Trailhead',
  meetingDay: 'tuesday',
  meetingTime: '3:00 PM',
  zoomUrl: 'https://ucsc.zoom.us/j/1',
  assignedTa: null,
  present: 0,
  total: 4,
};

function open(team: TeamMeetingItem = TEAM) {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(<AddZoomModal isOpen team={team} meetingInWeek={2} onClose={onClose} onSaved={onSaved} />);
  return { onSaved, onClose, user: userEvent.setup() };
}

async function typeLink(user: ReturnType<typeof userEvent.setup>, link: string) {
  const field = screen.getByLabelText('Zoom meeting URL');
  await user.clear(field);
  if (link) await user.type(field, link);
}

beforeEach(() => {
  vi.resetAllMocks();
  api.updateProjectMeetingSlot.mockResolvedValue({});
});

describe('AddZoomModal', () => {
  it.each(['zoom room 5', 'ucsc.zoom.us/j/1', 'javascript:alert(1)'])(
    'refuses %j beside the field and sends nothing',
    async (link) => {
      const { user, onSaved } = open();
      await typeLink(user, link);
      await user.click(screen.getByRole('button', { name: 'Save link' }));

      expect(screen.getByRole('alert')).toHaveTextContent(LINK_ERROR);
      expect(api.updateProjectMeetingSlot).not.toHaveBeenCalled();
      expect(onSaved).not.toHaveBeenCalled();
    },
  );

  it('saves a full link, trimmed', async () => {
    const { user, onSaved } = open();
    await typeLink(user, '  https://ucsc.zoom.us/j/2 ');
    await user.click(screen.getByRole('button', { name: 'Save link' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.updateProjectMeetingSlot).toHaveBeenCalledWith('p1', {
      meeting_in_week: 2,
      zoom_url: 'https://ucsc.zoom.us/j/2',
      meeting_day: 'tuesday',
      meeting_time: '3:00 PM',
    });
    expect(onSaved).toHaveBeenCalledWith('p1', {
      zoomUrl: 'https://ucsc.zoom.us/j/2',
      meetingDay: 'tuesday',
      meetingTime: '3:00 PM',
    });
  });

  it('still saves a blank link, which clears it', async () => {
    const { user, onSaved } = open();
    await typeLink(user, '');
    await user.click(screen.getByRole('button', { name: 'Save link' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.updateProjectMeetingSlot.mock.calls[0][1].zoom_url).toBe('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("shows the API's words when it refuses the link with a 422", async () => {
    api.updateProjectMeetingSlot.mockRejectedValue(
      new ApiError(
        422,
        [{ type: 'value_error', loc: ['body', 'zoom_url'], msg: `Value error, ${LINK_ERROR}` }],
        'Request failed with status 422',
      ),
    );
    const { user, onSaved } = open();
    await user.click(screen.getByRole('button', { name: 'Save link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(LINK_ERROR);
    expect(screen.getByRole('alert')).not.toHaveTextContent('Value error');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("shows another failure's own message", async () => {
    api.updateProjectMeetingSlot.mockRejectedValue(new ApiError(403, 'Not allowed', 'Request failed with status 403'));
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Save link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Not allowed');
  });
});
