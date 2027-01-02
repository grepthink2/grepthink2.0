/** Uploading a roster: what the page says about the students added and the rows left out. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const selected = vi.hoisted(() => ({ id: 'c1' }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: { id: selected.id, name: 'CSE 115C', course_code: 'ABC123' } }),
  useSelectedClassRole: () => 'instructor',
}));
vi.mock('@/lib/api', () => ({
  ApiError: class extends Error {},
  api: { getClassRoster: vi.fn(), previewClassRoster: vi.fn(), uploadClassRoster: vi.fn() },
}));
// Charts are not what is under test, and recharts needs a layout engine.
vi.mock('@features/app/components/Roster/PieCharts', () => ({ default: () => null }));

import { api, type ApiRosterUploadResult, type ApiSkippedRosterRow } from '@/lib/api';
import { uploadAnswer } from '@/test/rosterUpload';
import Roster from '../Roster';

/** A file with two sections. */
const answer = (students: number, skipped_rows: ApiSkippedRosterRow[]) => uploadAnswer({
  inserted_count: students + 1, // one of them Dropped, whom the page does not count
  skipped_rows,
  sections: [{ name: '01', students: students - 1 }, { name: '02', students: 1 }],
});

/** What the API answers, asked or uploaded. */
function answers(result: ApiRosterUploadResult) {
  vi.mocked(api.previewClassRoster).mockResolvedValue(result);
  vi.mocked(api.uploadClassRoster).mockResolvedValue(result);
}

async function upload(user: ReturnType<typeof userEvent.setup>, container: HTMLElement) {
  await user.upload(
    container.querySelector<HTMLInputElement>('input[type="file"]')!,
    new File(['x'], 'roster.csv', { type: 'text/csv' }),
  );
  const question = within(await screen.findByRole('dialog', { name: 'Upload roster.csv?' }));
  await waitFor(() => expect(question.getByRole('button', { name: 'Upload' })).toBeEnabled());
  await user.click(question.getByRole('button', { name: 'Upload' }));
}

describe('Roster — uploading a CSV', () => {
  beforeEach(() => {
    selected.id = 'c1';
    vi.mocked(api.getClassRoster).mockResolvedValue({ students: [], uploaded_at: null });
  });
  afterEach(() => vi.restoreAllMocks());

  it('counts the students added and names the rows skipped, until dismissed', async () => {
    answers(
      answer(142, [
        { row: 3, name: 'Nora Mail' },
        { row: 5, name: null },
      ]),
    );
    const user = userEvent.setup();
    const { container } = render(<Roster />, { wrapper: MemoryRouter });
    await upload(user, container);

    expect(await screen.findByText('Roster uploaded: 142 students.')).toBeInTheDocument();
    expect(screen.getByText('2 rows were skipped: no email')).toBeInTheDocument();
    expect(screen.getByText('Nora Mail (row 3), Row 5')).toBeInTheDocument();

    const [, dismissSkipped] = screen.getAllByRole('button', { name: 'Dismiss' });
    await user.click(dismissSkipped);
    expect(screen.queryByText(/skipped/)).not.toBeInTheDocument();
  });

  it('lists ten rows and counts the rest', async () => {
    const rows = Array.from({ length: 13 }, (_, i) => ({ row: i + 2, name: null }));
    answers(answer(1, rows));
    const user = userEvent.setup();
    const { container } = render(<Roster />, { wrapper: MemoryRouter });
    await upload(user, container);

    expect(await screen.findByText(/^Row 2, .*Row 11, and 3 more$/)).toBeInTheDocument();
    expect(await screen.findByText('Roster uploaded: 1 student.')).toBeInTheDocument();
  });

  it('says nothing of skipped rows when there are none, or in another class', async () => {
    answers(answer(2, [{ row: 3, name: 'Nora Mail' }]));
    const user = userEvent.setup();
    const { container, rerender } = render(<Roster />, { wrapper: MemoryRouter });
    await upload(user, container);
    expect(await screen.findByText(/skipped/)).toBeInTheDocument();

    selected.id = 'c2';
    rerender(<Roster />);
    expect(screen.queryByText(/skipped/)).not.toBeInTheDocument();
    selected.id = 'c1';
    rerender(<Roster />);
    expect(screen.getByText(/skipped/)).toBeInTheDocument();

    answers(answer(3, []));
    await upload(user, container);
    await waitFor(() => expect(screen.getByText('Roster uploaded: 3 students.')).toBeInTheDocument());
    expect(screen.queryByText(/skipped/)).not.toBeInTheDocument();
  });
});
