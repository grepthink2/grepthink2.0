/** Final Reviews as it changes: a seat taken, the sign-ups opened, the shared Zoom room edited. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiFinalReviewSchedule, ApiFinalReviewTeam } from '@/lib/api';
import { stubMotion } from '@/test/motion';

const viewer = vi.hoisted(() => ({ role: 'ta' as 'instructor' | 'ta', id: 'me' }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: { id: 'class-1', name: 'CSE115C' } }),
  useSelectedClassRole: () => viewer.role,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: viewer.id } }) }));
vi.mock('@/lib/api', () => ({
  api: {
    getFinalReviewSchedule: vi.fn(),
    getClassTAs: vi.fn(),
    getClassForms: vi.fn(),
    setReviewTA: vi.fn(),
    releaseReviewTA: vi.fn(),
    setReviewWindow: vi.fn(),
    setReviewZoom: vi.fn(),
  },
}));

import { api } from '@/lib/api';
import FinalReviews from '../FinalReviews';

const team = (id: string, day: string): ApiFinalReviewTeam => ({
  project_id: id,
  name: `Team ${id}`,
  final_review_at: `2026-12-${day}T20:00:00Z`,
  home_ta: { user_id: 'home', name: 'Hana' },
  review_ta: null,
});
/** What the API holds. */
let stored: ApiFinalReviewSchedule;
const ok = {} as never;

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
  viewer.role = 'ta';
  stored = {
    class_id: 'class-1',
    review_zoom_url: 'https://ucsc.zoom.us/j/9',
    review_period_open: true,
    my_review_count: 0,
    teams: [team('A', '01'), team('B', '03')],
  };
  vi.mocked(api.getFinalReviewSchedule).mockImplementation(async () => structuredClone(stored));
  vi.mocked(api.getClassTAs).mockResolvedValue({ tas: [] });
  vi.mocked(api.getClassForms).mockResolvedValue({ forms: [] });
});
afterEach(() => motion.restore());

async function open() {
  render(<MemoryRouter><FinalReviews /></MemoryRouter>);
  await screen.findByText('Team A');
  return userEvent.setup();
}
const row = (id: string) => within(screen.getByText(`Team ${id}`).closest<HTMLElement>('.fr-row')!);
const live = <T extends Element>(els: T[]) => els.filter((el) => !el.closest('[inert], [aria-hidden="true"]'));
const arrivals = () => motion.played.filter(({ el }) => el.matches('.fr-day'));

describe('Final Reviews: the days', () => {
  it('arrive once, and not again when a sign-up is read back', async () => {
    vi.mocked(api.setReviewTA).mockResolvedValue(ok);
    const user = await open();
    expect(arrivals()).toHaveLength(2);
    await user.click(row('A').getByRole('button', { name: 'Sign up to review' }));
    await waitFor(() => expect(api.getFinalReviewSchedule).toHaveBeenCalledTimes(2));
    expect(arrivals()).toHaveLength(2);
  });
});

describe('Final Reviews: the Review TA’s seat', () => {
  it('crossfades from the button to your name, and the button can no longer be pressed', async () => {
    vi.mocked(api.setReviewTA).mockImplementation(async () => {
      stored.teams[0].review_ta = { user_id: 'me', name: 'Raj' };
      stored.my_review_count = 1;
      return ok;
    });
    const user = await open();
    await user.click(row('A').getByRole('button', { name: 'Sign up to review' }));
    expect(await row('A').findByRole('button', { name: 'Release' })).toBeInTheDocument();
    expect(row('A').queryByRole('button', { name: 'Sign up to review' })).toBeNull();
    expect(row('A').getByText('Sign up to review').closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(row('A').queryByText('Sign up to review')).toBeNull();
    expect(screen.getByTestId('my-review-count')).toHaveTextContent('You’re reviewing 1 team');
    // The other seat never moved.
    expect(row('B').getByRole('button', { name: 'Sign up to review' })).toBeEnabled();
  });

  it('shows who has it, and why, when another TA got there first', async () => {
    vi.mocked(api.setReviewTA).mockImplementation(async () => {
      stored.teams[0].review_ta = { user_id: 'other', name: 'Grace Kim' };
      throw new Error('Another TA is already reviewing this team');
    });
    const user = await open();
    await user.click(row('A').getByRole('button', { name: 'Sign up to review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Another TA is already reviewing this team');
    await motion.finish();
    expect(row('A').getByText('Grace Kim')).toBeInTheDocument();
    expect(row('A').queryByRole('button', { name: /Release|Sign up/ })).toBeNull();
    expect(row('B').getByRole('button', { name: 'Sign up to review' })).toBeEnabled();
  });
});

describe('Final Reviews: the instructor’s controls', () => {
  beforeEach(() => {
    viewer.role = 'instructor';
  });

  it('names the sign-ups button by what it does now, over a width that fits both', async () => {
    vi.mocked(api.setReviewWindow).mockImplementation(async () => {
      stored.review_period_open = false;
      return ok;
    });
    const user = await open();
    const button = screen.getByRole('button', { name: 'Close sign-ups' });
    expect(button).toHaveTextContent('Open sign-ups');
    await user.click(button);
    await waitFor(() => expect(button).toHaveAccessibleName('Open sign-ups'));
    expect(button).toHaveTextContent('Close sign-ups');
  });

  it('swaps the Zoom room for its field with the cursor in it, and back', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const field = screen.getByPlaceholderText('https://ucsc.zoom.us/j/…');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('https://ucsc.zoom.us/j/9');
    await motion.finish();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(field.closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeEnabled();
    await motion.finish();
    expect(field).not.toBeInTheDocument();
  });

  it('fades each day’s Join Zoom out when the room is cleared, still a link to the old room', async () => {
    vi.mocked(api.setReviewZoom).mockImplementation(async () => {
      stored.review_zoom_url = null;
      return ok;
    });
    const user = await open();
    const links = screen.getAllByRole('link', { name: 'Join Zoom' });
    expect(links).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByPlaceholderText('https://ucsc.zoom.us/j/…'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(live(links)).toHaveLength(0));
    const leaving = screen.getAllByText('Join Zoom');
    expect(leaving).toHaveLength(2);
    expect(leaving[0].closest('a')).toHaveAttribute('href', 'https://ucsc.zoom.us/j/9');
    await motion.finish();
    expect(screen.queryByText('Join Zoom')).toBeNull();
  });
});
