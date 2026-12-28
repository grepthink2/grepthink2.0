import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiSchedule, ApiScheduleItem } from '@/lib/api';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({ getSchedule: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

import HomeSchedule, { type HomeScheduleProps } from '../components/HomeSchedule';
import { announceScheduleChanged } from '../scheduleChanged';

/** UTC-8 all year, for the school and the viewer. */
const ZONE = 'Etc/GMT+8';
/** Tue Nov 10, 2026, 3:12 PM at UTC-8. */
const NOW = new Date('2026-11-10T23:12:00Z');

const item = (id: string, starts_at: string, over: Partial<ApiScheduleItem> = {}): ApiScheduleItem => ({
  id,
  kind: 'meeting',
  title: id,
  starts_at,
  ends_at: new Date(new Date(starts_at).getTime() + 30 * 60_000).toISOString(),
  all_day: false,
  ...over,
});
const answer = (...items: ApiScheduleItem[]): ApiSchedule => ({ lens: 'student', items });

const STANDUP = item('Standup', '2026-11-10T17:00:00Z');
const REVIEW = item('Review', '2026-11-11T00:00:00Z', { zoom_url: 'https://zoom.example/1' }); // 4 PM today
const PLANNING = item('Planning', '2026-11-11T18:00:00Z', { zoom_url: 'https://zoom.example/2' }); // tomorrow

const tree = (props: Partial<HomeScheduleProps>) => (
  <MemoryRouter initialEntries={['/app/home']}>
    <HomeSchedule classId="c1" schoolZone={ZONE} now={NOW} zone={ZONE} {...props} />
  </MemoryRouter>
);
function renderHome(props: Partial<HomeScheduleProps> = {}) {
  const result = render(tree(props));
  return { ...result, rerenderWith: (next: Partial<HomeScheduleProps>) => result.rerender(tree(next)) };
}
const rowOf = (title: string) => screen.getByText(title).closest('.gt-sched-item') as HTMLElement;

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  api.getSchedule.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
  motion = stubMotion();
});
afterEach(() => {
  motion.restore();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the week while it changes', () => {
  it('arrives once, and a change in the class keeps the rows, folds the new one in and the gone one out', async () => {
    api.getSchedule.mockResolvedValue(answer(STANDUP, REVIEW));
    renderHome();
    await screen.findByText('Standup');
    expect(motion.played.length).toBeGreaterThan(0);
    // The heading sticks to the window: its words arrive, it does not.
    expect(motion.played.some(({ el }) => el.matches('.gt-sched-day'))).toBe(false);
    await motion.finish();
    motion.played.length = 0;

    let land!: (value: ApiSchedule) => void;
    api.getSchedule.mockReturnValue(new Promise((resolve) => { land = resolve; }));
    act(() => announceScheduleChanged('c1'));
    expect(screen.getByText('Standup')).toBeInTheDocument();
    expect(document.querySelector('.gt-skeleton')).toBeNull();

    await act(async () => land(answer(REVIEW, PLANNING)));
    expect(screen.getByText('Standup').closest('[inert]')).not.toBeNull();
    expect(rowOf('Planning')).toBeInTheDocument();
    expect(motion.played).toHaveLength(0);
    await motion.finish();
    expect(screen.queryByText('Standup')).not.toBeInTheDocument();
  });

  it('keeps the rows at midnight, takes yesterday out, renames tomorrow, and neither scrolls nor takes focus', async () => {
    api.getSchedule.mockResolvedValue(answer(STANDUP, PLANNING));
    const { rerenderWith } = renderHome();
    const link = await screen.findByRole('link', { name: 'Zoom' });
    await motion.finish();
    link.focus();
    api.getSchedule.mockReturnValue(new Promise(() => {}));

    rerenderWith({ now: new Date('2026-11-11T08:00:30Z') });
    expect(screen.getByText('Standup').closest('[inert]')).not.toBeNull();
    expect(rowOf('Planning')).toBeInTheDocument();
    const heading = rowOf('Planning').closest('.gt-sched__day')?.querySelector('h3');
    expect(heading).toHaveAccessibleName('Today');
    expect(link).toHaveFocus();
    await motion.finish();
    expect(screen.queryByText('Standup')).not.toBeInTheDocument();
    expect(link).toHaveFocus();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('turns Zoom into Join Zoom and marks the row Live in place, on the same link', async () => {
    api.getSchedule.mockResolvedValue(answer(REVIEW));
    const { rerenderWith } = renderHome();
    const link = await screen.findByRole('link', { name: 'Zoom' });
    const reserved = () => Array.from(link.querySelectorAll('.gt-swap__layer--reserve'), (el) => el.textContent);
    expect(reserved()).toEqual(['Join Zoom', 'Zoom']);
    await motion.finish();
    link.focus();

    rerenderWith({ now: new Date('2026-11-11T00:01:00Z') });
    expect(screen.getByRole('link', { name: 'Join Zoom' })).toBe(link);
    expect(link).toHaveFocus();
    expect(reserved()).toEqual(['Join Zoom', 'Zoom']);
    expect(within(rowOf('Review')).getByText('Live')).toBeInTheDocument();
    expect(rowOf('Review')).toHaveAttribute('aria-current', 'true');

    rerenderWith({ now: new Date('2026-11-11T01:00:00Z') });
    expect(link.closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(link).not.toBeInTheDocument();
  });

  it('swaps another week at once, with no arrival', async () => {
    api.getSchedule.mockResolvedValue(answer(STANDUP, item('Demo', '2026-11-17T18:00:00Z')));
    renderHome();
    await screen.findByText('Standup');
    await motion.finish();
    motion.played.length = 0;
    act(() => screen.getByRole('button', { name: 'Next week' }).click());
    expect(screen.queryByText('Standup')).not.toBeInTheDocument();
    expect(await screen.findByText('Demo')).toBeInTheDocument();
    expect(motion.played).toHaveLength(0);
  });
});

describe('an empty week', () => {
  const slug = () => document.querySelector('.gt-slug');
  const DEMO = item('Demo', '2026-11-24T18:00:00Z');

  it('has no slug while it looks ahead or beside what is next, and folds "Next up" in', async () => {
    let land!: (value: ApiSchedule) => void;
    api.getSchedule.mockResolvedValueOnce(answer()).mockReturnValue(new Promise((resolve) => { land = resolve; }));
    renderHome();
    await screen.findByText(/^Nothing else scheduled/);
    await waitFor(() => expect(api.getSchedule).toHaveBeenCalledTimes(2));
    expect(slug()).toBeNull();
    await act(async () => land(answer(DEMO)));
    expect(screen.getByText(/^Next up: Demo/).closest('.gt-fold')).toHaveAttribute('data-folding');
    expect(slug()).toBeNull();
  });

  it('lets the slug go on, not start again, when something is planned while it crosses', async () => {
    api.getSchedule.mockResolvedValue(answer());
    renderHome();
    await waitFor(() => expect(slug()).not.toBeNull());
    const crossing = slug();
    api.getSchedule.mockImplementation((_id: string, from: Date) =>
      Promise.resolve(from.getTime() > NOW.getTime() ? answer(DEMO) : answer()));
    act(() => announceScheduleChanged('c1'));
    await screen.findByText(/^Next up: Demo/);
    expect(slug()).toBe(crossing);
  });
});
