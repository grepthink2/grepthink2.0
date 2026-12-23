import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import CourseBand from '../components/CourseBand';

describe('CourseBand', () => {
  it('lists six things a course needs and ends on the two actions', () => {
    render(<MemoryRouter><CourseBand /></MemoryRouter>);
    const band = screen.getByRole('region', { name: 'Everything else a project course needs' });
    expect(band).toHaveAttribute('id', 'run-the-course');
    expect(within(band).getAllByRole('listitem').map((li) => li.querySelector('h3')?.textContent)).toEqual([
      'Rosters', 'Team placement', 'TA meetings', 'Office hours and schedule', 'Final reviews', 'Messages',
    ]);
    expect(within(band).getByText('Give each team a second reviewer. Both TAs score the team and write notes.')).toBeInTheDocument();
    expect(within(band).getByRole('link', { name: 'Start a class' })).toHaveAttribute('href', '/instructorsignup');
    expect(within(band).getByRole('link', { name: 'Talk to us' })).toHaveAttribute('href', '/contact');
  });
});
