import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReportCheckCard } from '../ReportCheckCard';

describe('ReportCheckCard', () => {
  it('marks matching rows and offers Review only on the rest', async () => {
    const onReview = vi.fn();
    render(
      <ReportCheckCard
        project="ShoeShopper"
        rows={[
          { text: '4 reports match closed work' },
          { kind: 'review', text: 'Alex: reports 35%, closed 1 of 6 tasks', onReview },
        ]}
      />,
    );
    const card = screen.getByRole('group', { name: 'Week 5 status reports' });
    expect(card).toHaveTextContent('ShoeShopper');
    const [match, review] = within(card).getAllByRole('listitem');
    expect(match).toHaveClass('gt-asst-report__row--match');
    expect(within(match).queryByRole('button')).not.toBeInTheDocument();
    expect(review).toHaveClass('gt-asst-report__row--review');

    await userEvent.click(within(review).getByRole('button', { name: 'Review' }));
    expect(onReview).toHaveBeenCalledOnce();
  });
});
