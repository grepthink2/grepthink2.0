/** The instructor's way from Final Reviews into the class's review form. */
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ApiFormSummary } from '@/lib/api';
import { deferred } from '@/test/deferred';
import FinalReviews from '../FinalReviews';

const viewer = vi.hoisted(() => ({ role: 'instructor' as 'instructor' | 'ta' }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: { id: 'class-1', name: 'CSE115B' } }),
  useSelectedClassRole: () => viewer.role,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/api', () => ({ api: { getFinalReviewSchedule: vi.fn(), getClassTAs: vi.fn(), getClassForms: vi.fn() } }));
import { api } from '@/lib/api';

const mocked = vi.mocked(api);
const form = (rest: Partial<ApiFormSummary> = {}): ApiFormSummary => ({
  id: 'f', use: 'final_review', title: 'Review', status: 'draft', version: null, has_changes: false, assignment_id: null, saved_at: null, ...rest,
});
const open = async () => {
  render(<MemoryRouter><FinalReviews /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Final Reviews' });
};
const way = (name = 'Review form') => screen.findByRole('link', { name });

beforeEach(() => {
  vi.resetAllMocks();
  viewer.role = 'instructor';
  mocked.getClassTAs.mockResolvedValue({ tas: [] });
  mocked.getFinalReviewSchedule.mockResolvedValue({
    class_id: 'class-1', review_zoom_url: null, review_period_open: true, my_review_count: 0, teams: [],
  });
});

describe('FinalReviews: the review form', () => {
  it('invites an instructor whose class has none to set it up', async () => {
    mocked.getClassForms.mockResolvedValue({ forms: [form({ use: 'assignment', assignment_id: 'a' })] });
    await open();
    expect(await way('Set up the review form')).toHaveAttribute('href', '/app/forms/review');
    expect(screen.queryByText('Draft')).not.toBeInTheDocument();
  });

  it.each([
    ['Draft', form()],
    ['Published', form({ status: 'published', version: 1 })],
    ['Published, with changes', form({ status: 'published', version: 1, has_changes: true })],
  ])('says the form is: %s', async (status, one) => {
    mocked.getClassForms.mockResolvedValue({ forms: [one] });
    await open();
    expect(await screen.findByText(status)).toBeInTheDocument();
    expect(await way()).toHaveAttribute('href', '/app/forms/review');
  });

  it('shows nothing new to a TA, and asks for nothing', async () => {
    viewer.role = 'ta';
    await open();
    expect(screen.queryByRole('link', { name: /review form/i })).not.toBeInTheDocument();
    expect(mocked.getClassForms).not.toHaveBeenCalled();
  });

  it('does not wait for the form, and keeps the link when it cannot be read', async () => {
    const reply = deferred<{ forms: ApiFormSummary[] }>();
    mocked.getClassForms.mockReturnValue(reply.promise);
    await open();
    expect(await way()).toBeInTheDocument();
    await act(async () => reply.reject(new Error('Down')));
    expect(await way()).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
