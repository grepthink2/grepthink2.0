import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SidebarScene } from '../SidebarScene';

it('opens the group of the page it marks, and shows the others by their titles', () => {
  const { container } = render(<SidebarScene role="ta" from="TA Duties" to="Coursework" mark="TSRs" />);
  for (const shown of ['TA Duties', 'TA Meetings', 'TSRs', 'Final Reviews', 'Team', 'Coursework']) {
    expect(screen.getByText(shown)).toBeInTheDocument();
  }
  for (const away of ['Classes', 'My Project', 'Assignments']) expect(screen.queryByText(away)).not.toBeInTheDocument();
  const spots = container.querySelectorAll('[data-spot]');
  expect(Array.from(spots, (spot) => spot.textContent)).toEqual(['TSRs']);
});

it('draws the pages in no group that lie between', () => {
  render(<SidebarScene role="instructor" from="Classes" to="Teams" mark="Create Class" />);
  expect(screen.getByText('Dashboard')).toBeInTheDocument();
  expect(screen.queryByText('Projects')).not.toBeInTheDocument();
});
