/** The roster's enrollment timeline, a kit Modal that loads afresh on every opening. */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRosterTimelineStudent } from '@/lib/api';

vi.mock('@/lib/api', () => ({ api: { getClassRosterTimeline: vi.fn() } }));

import { api } from '@/lib/api';
import RosterTimelineModal from '../RosterTimelineModal';

const ADA: ApiRosterTimelineStudent = {
  id: 's1',
  name: 'Ada Lovelace',
  email: 'ada@ucsc.edu',
  class_status: 'enrolled',
  enrolled_at: '2026-01-05T18:00:00Z',
  team_joined_at: null,
  project_name: null,
  dropped_at: null,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

describe('RosterTimelineModal', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getClassRosterTimeline).mockResolvedValue({ students: [ADA] });
  });

  it('is a named dialog that lists the class timeline', async () => {
    render(<RosterTimelineModal isOpen onClose={() => {}} classId="c1" />);

    expect(screen.getByRole('dialog', { name: 'Enrollment Timeline' })).toBeInTheDocument();
    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(api.getClassRosterTimeline).toHaveBeenCalledWith('c1');
  });

  it('closes on Esc and from its Close button, even while it loads', async () => {
    vi.mocked(api.getClassRosterTimeline).mockReturnValue(new Promise(() => {}));
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<RosterTimelineModal isOpen onClose={onClose} classId="c1" />);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);

    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    await user.click(closeButtons[closeButtons.length - 1]);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps Tab inside the dialog', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Behind</button>
        <RosterTimelineModal isOpen onClose={() => {}} classId="c1" />
      </>,
    );
    await screen.findByText('Ada Lovelace');
    const dialog = screen.getByRole('dialog', { name: 'Enrollment Timeline' });

    for (let i = 0; i < 4; i += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it('starts from a loading state on reopening, without the last rows', async () => {
    const view = render(<RosterTimelineModal isOpen onClose={() => {}} classId="c1" />);
    await screen.findByText('Ada Lovelace');

    view.rerender(<RosterTimelineModal isOpen={false} onClose={() => {}} classId="c1" />);
    const next = deferred<{ students: ApiRosterTimelineStudent[] }>();
    vi.mocked(api.getClassRosterTimeline).mockReturnValue(next.promise);
    view.rerender(<RosterTimelineModal isOpen onClose={() => {}} classId="c1" />);

    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();

    await act(async () => next.resolve({ students: [] }));
    expect(screen.getByText('No students on the roster yet.')).toBeInTheDocument();
  });
});
