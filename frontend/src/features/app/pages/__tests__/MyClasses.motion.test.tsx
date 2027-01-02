/** What moves on My Classes: the first arrival, a card that leaves, and the notes a finished action gives. */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';

const ctx = vi.hoisted(() => ({
  visibleClasses: [] as unknown[],
  loading: false,
  successMessage: null as string | null,
  setSuccessMessage: vi.fn(),
  setSelectedClass: vi.fn(),
  getClassStatus: (cls: { status: string }) => cls.status,
  refreshClasses: vi.fn(() => Promise.resolve()),
  previewClassId: null,
}));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ ...ctx }) }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ canCreateClasses: false }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));
vi.mock('@/lib/api', () => ({ api: { leaveClass: vi.fn() } }));
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useOutletContext: () => ({ openJoinClassModal: vi.fn() }),
}));

import MyClasses from '../MyClasses';

const UCSC = { id: 'ucsc', name: 'UC Santa Cruz', slug: 'ucsc' };
const IST = { id: 'ist', name: 'Istinye', slug: 'ist' };
const cls = (id: string, more = {}) => ({
  id, name: `Class ${id}`, created_by: 'p', created_at: '', status: 'active', my_role: 'student', institution: UCSC, enrolled_count: 3, ...more,
});
const page = () => <MemoryRouter><MyClasses /></MemoryRouter>;
const card = (id: string) => document.querySelector<HTMLElement>(`[data-reorder-id="${id}"]`);
const pickFilter = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name: /^Filter courses/ }));
  await userEvent.click(screen.getByRole('menuitemradio', { name }));
};
const names = () => Array.from(document.querySelectorAll<HTMLElement>('[data-reorder-id]'), (el) => el.dataset.reorderId);

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.clearAllMocks();
  motion = stubMotion();
  Object.assign(ctx, { visibleClasses: [cls('a'), cls('b'), cls('c')], loading: false, successMessage: null });
  // jsdom lays nothing out: a card's place is its place in the list.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const at = names().indexOf((this as HTMLElement).dataset.reorderId);
    return new DOMRect(Math.max(at, 0) * 100, 0, 100, 100);
  });
});
afterEach(() => {
  motion.restore();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('My Classes — cards arriving', () => {
  it('play once when the first load is in, and not on a poll or a filter', async () => {
    ctx.loading = true;
    const { rerender } = render(page());
    expect(motion.played).toHaveLength(0);
    ctx.loading = false;
    rerender(page());
    expect(motion.played.map(({ el }) => (el as HTMLElement).dataset.reorderId)).toEqual(['a', 'b', 'c']);

    ctx.visibleClasses = [cls('a', { enrolled_count: 4 }), cls('b'), cls('c')];
    rerender(page());
    expect(screen.getByText('4 enrolled')).toBeInTheDocument();
    await pickFilter('Completed');
    await pickFilter('All');
    expect(motion.played).toHaveLength(3);
  });

  it('do not play when the list is already loaded', () => {
    render(page());
    expect(motion.played).toHaveLength(0);
  });
});

describe('My Classes — a card leaving', () => {
  it('fades out in its place, inert, and then the others glide', async () => {
    const { rerender } = render(page());
    ctx.visibleClasses = [cls('a'), cls('c')];
    rerender(page());
    expect(names()).toEqual(['a', 'b', 'c']);
    expect(card('b')).toHaveAttribute('inert');
    expect(card('b')).toHaveClass('my-classes-card--leaving');
    expect(card('b')).toHaveTextContent('Class b');
    expect(motion.played).toHaveLength(0);

    await motion.finish();
    expect(names()).toEqual(['a', 'c']);
    expect(motion.played.map(({ el }) => (el as HTMLElement).dataset.reorderId)).toEqual(['c']);
  });

  it("keeps its school's heading and the role labels until it has gone", async () => {
    ctx.visibleClasses = [cls('a'), cls('b', { institution: IST, my_role: 'ta' })];
    const { rerender } = render(page());
    ctx.visibleClasses = [cls('a')];
    rerender(page());
    expect(screen.getByRole('heading', { name: 'Istinye' })).toBeInTheDocument();
    expect(screen.getByText('TA')).toBeInTheDocument();
    await motion.finish();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('gives way to the empty message only once the last one has gone', async () => {
    ctx.visibleClasses = [cls('a')];
    const { rerender } = render(page());
    ctx.visibleClasses = [];
    rerender(page());
    expect(screen.queryByText('You are not in any classes yet.')).not.toBeInTheDocument();
    await motion.finish();
    expect(screen.getByText('You are not in any classes yet.')).toBeInTheDocument();
  });

  it('comes back in its place when its class does', async () => {
    const { rerender } = render(page());
    ctx.visibleClasses = [cls('a'), cls('c')];
    rerender(page());
    ctx.visibleClasses = [cls('a'), cls('b'), cls('c')];
    rerender(page());
    await motion.finish();
    expect(names()).toEqual(['a', 'b', 'c']);
    expect(card('b')).not.toHaveAttribute('inert');
  });

  it('goes at once when a filter is picked as it leaves', async () => {
    const { rerender } = render(page());
    ctx.visibleClasses = [cls('a'), cls('c')];
    rerender(page());
    expect(names()).toEqual(['a', 'b', 'c']);
    await pickFilter('Active');
    expect(names()).toEqual(['a', 'c']);
  });

  it('goes at once under a filter', async () => {
    ctx.visibleClasses = [cls('a'), cls('b', { status: 'complete' })];
    render(page());
    await pickFilter('Active');
    expect(names()).toEqual(['a']);
  });
});

describe('My Classes — finished actions', () => {
  it('says what was done in a success toast, once', () => {
    ctx.successMessage = 'You have left Class b.';
    const { unmount } = render(page());
    expect(screen.getByText('You have left Class b.').closest('.gt-toast--success')).toBeInTheDocument();
    unmount();
    expect(ctx.setSuccessMessage).toHaveBeenLastCalledWith(null);
  });

  it('confirms a copied code on its own card for two seconds, whichever was copied before', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn() } });
    ctx.visibleClasses = [cls('a', { my_role: 'instructor', course_code: 'AAAA1111' }), cls('b', { my_role: 'instructor', course_code: 'BBBB2222' })];
    render(page());
    const [first, second] = screen.getAllByRole('button', { name: /^Copy access code/ });
    await user.click(first);
    expect(first).toHaveAccessibleName('Access code copied');
    // Both labels hold the pill's width.
    expect(first.querySelectorAll('.gt-swap__layer--reserve')).toHaveLength(2);
    await act(() => vi.advanceTimersByTimeAsync(1500));
    await user.click(second);
    expect(first).toHaveAccessibleName('Copy access code AAAA1111');
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(second).toHaveAccessibleName('Access code copied');
    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(second).toHaveAccessibleName('Copy access code BBBB2222');
  });

  it('shrinks no button when it is pressed', () => {
    expect(cssRules('.my-classes-card-code-tag:active')).toHaveLength(0);
    expect(cssRules('.my-classes-card-code-tag').some((rule) => rule.getPropertyValue('transition').includes('transform'))).toBe(false);
  });
});
