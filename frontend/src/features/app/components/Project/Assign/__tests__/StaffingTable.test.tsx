import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import StaffingTable from '../StaffingTable';
import type { RankedStaffingProject } from '../assignTypes';

function project(
  id: string,
  name: string,
  ranks: Pick<RankedStaffingProject, 'sumRanks' | 'totalRank' | 'breadth'>,
): RankedStaffingProject {
  return {
    id,
    name,
    sponsor: '',
    popularity: 0,
    seatsTaken: 0,
    totalSeats: 4,
    depth: 0,
    strength: 0,
    bRank: 1,
    dRank: 1,
    sRank: 1,
    ...ranks,
  };
}

// Listed in no rank order, so the table's own sort decides what comes first.
const PROJECTS: RankedStaffingProject[] = [
  project('p-b', 'Beacon', { totalRank: 2, sumRanks: 9, breadth: 1 }),
  project('p-c', 'Comet', { totalRank: 3, sumRanks: 3, breadth: 9 }),
  project('p-a', 'Atlas', { totalRank: 1, sumRanks: 6, breadth: 5 }),
];

function renderTable() {
  render(<StaffingTable projects={PROJECTS} onAddSeat={vi.fn()} onRemoveSeat={vi.fn()} />);
}

/** The project names, top row first. */
function rowNames(): string[] {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.querySelector('td')?.textContent ?? '');
}

describe('StaffingTable', () => {
  it('opens sorted by total rank, the most desirable project first', () => {
    renderTable();

    expect(rowNames()).toEqual(['Atlas', 'Beacon', 'Comet']);
  });

  it('starts a rank column ascending on its first click, and flips on the second', async () => {
    const user = userEvent.setup();
    renderTable();

    await user.click(screen.getByRole('columnheader', { name: /Sum/ }));
    expect(rowNames()).toEqual(['Comet', 'Atlas', 'Beacon']);

    await user.click(screen.getByRole('columnheader', { name: /Sum/ }));
    expect(rowNames()).toEqual(['Beacon', 'Atlas', 'Comet']);
  });

  it('starts a metric column descending, the highest value first', async () => {
    const user = userEvent.setup();
    renderTable();

    await user.click(screen.getByRole('columnheader', { name: /Breadth/ }));

    expect(rowNames()).toEqual(['Comet', 'Atlas', 'Beacon']);
  });
});
