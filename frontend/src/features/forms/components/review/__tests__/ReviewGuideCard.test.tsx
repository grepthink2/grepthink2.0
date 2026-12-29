import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { api } from '@/lib/api';
import { Where } from '@/test/Where';
import ReviewGuideCard from '../ReviewGuideCard';

const ctx = vi.hoisted(() => ({ selectedClass: { id: 'k' }, classes: [{ id: 'k' }, { id: 'z' }], setSelectedClass: vi.fn() }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ctx }));
vi.mock('@/lib/api', () => ({ api: { getReviewGuide: vi.fn() } }));
const mocked = vi.mocked(api);
const open = (classId = 'k') => render(<MemoryRouter><ReviewGuideCard classId={classId} /><Where /></MemoryRouter>);

beforeEach(() => vi.resetAllMocks());

describe('ReviewGuideCard', () => {
  it('draws nothing without a guide, or when it cannot be read', async () => {
    mocked.getReviewGuide.mockResolvedValueOnce({ guide: null }).mockRejectedValueOnce(new Error('Down'));
    for (const id of ['k', 'z']) {
      const { unmount } = open(id);
      await act(async () => {});
      expect(screen.queryByText('How you’ll be reviewed')).not.toBeInTheDocument();
      unmount();
    }
    expect(mocked.getReviewGuide).toHaveBeenCalledTimes(2);
  });

  it('links to the page with one', async () => {
    mocked.getReviewGuide.mockResolvedValue({ guide: { title: 'Review', sections: [] } });
    open();
    expect(await screen.findByRole('heading', { name: 'How you’ll be reviewed' })).toBeInTheDocument();
    expect(screen.getByText('Your instructor wrote what the review looks at.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Read it' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/review-guide');
    expect(ctx.setSelectedClass).not.toHaveBeenCalled();
  });

  it('turns to the team’s own class, whose guide the page reads', async () => {
    mocked.getReviewGuide.mockResolvedValue({ guide: { title: 'Review', sections: [] } });
    open('z');
    await userEvent.click(await screen.findByRole('link', { name: 'Read it' }));
    expect(ctx.setSelectedClass).toHaveBeenCalledExactlyOnceWith({ id: 'z' });
  });
});
