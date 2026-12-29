import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { api, type ApiReviewGuide } from '@/lib/api';
import ReviewGuidePage from '../ReviewGuidePage';

const ctx = vi.hoisted(() => ({ selectedClass: { id: 'k' } as { id: string } | null }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ctx }));
vi.mock('@/lib/api', () => ({ api: { getReviewGuide: vi.fn() } }));
const mocked = vi.mocked(api);

const guide = (title: string): ApiReviewGuide => ({
  title,
  sections: [
    { title: null, items: [{ question: 'Scope', note_md: 'Bring your **release plan**.' }] },
    { title: 'Demo', items: [{ question: 'Walkthrough', note_md: 'Ten minutes.' }] },
  ],
});
const page = () => <MemoryRouter><ReviewGuidePage /></MemoryRouter>;

beforeEach(() => {
  vi.resetAllMocks();
  ctx.selectedClass = { id: 'k' };
});

describe('ReviewGuidePage', () => {
  it('shows the form’s title and each Section’s questions with their notes', async () => {
    mocked.getReviewGuide.mockResolvedValue({ guide: guide('Final review, 115B') });
    render(page());
    expect(await screen.findByRole('heading', { name: 'How you’ll be reviewed' })).toBeInTheDocument();
    expect(screen.getByText('Final review, 115B')).toBeInTheDocument();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['How you’ll be reviewed', 'Scope', 'Demo', 'Walkthrough']);
    expect(screen.getByText('release plan')).toBeInTheDocument();
    expect(screen.getByText('Ten minutes.')).toBeInTheDocument();
  });

  it('says "Nothing here yet" when the guide is null', async () => {
    mocked.getReviewGuide.mockResolvedValue({ guide: null });
    render(page());
    expect(await screen.findByText('Nothing here yet')).toBeInTheDocument();
  });

  it('asks again when the selected class changes', async () => {
    mocked.getReviewGuide.mockImplementation(async (id) => ({ guide: guide(`Class ${id}`) }));
    const { rerender } = render(page());
    expect(await screen.findByText('Class k')).toBeInTheDocument();
    ctx.selectedClass = { id: 'z' };
    rerender(page());
    expect(await screen.findByText('Class z')).toBeInTheDocument();
    expect(screen.queryByText('Class k')).not.toBeInTheDocument();
  });

  it('with no class selected, shows the class selector’s empty state', () => {
    ctx.selectedClass = null;
    render(page());
    expect(screen.getByText('No class selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose a class' })).toBeInTheDocument();
    expect(mocked.getReviewGuide).not.toHaveBeenCalled();
  });

  it('offers another try when it cannot be read', async () => {
    mocked.getReviewGuide.mockRejectedValueOnce(new Error('Down')).mockResolvedValue({ guide: null });
    render(page());
    await userEvent.click(await screen.findByRole('button', { name: /try again/i }));
    await waitFor(() => expect(screen.getByText('Nothing here yet')).toBeInTheDocument());
  });
});
