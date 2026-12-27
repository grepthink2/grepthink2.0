/**
 * The final review page: the Meeting TA, the Review TA and the instructor score the same students,
 * often at the same time, so what each save sends is checked whole.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiFinalReviewDetail, ApiFinalReviewScoreRow, FinalReviewScoreRole } from '@/lib/api';
import FinalReviewDetail from '../FinalReviewDetail';

vi.mock('@/lib/api', () => ({
  api: {
    getFinalReviewDetail: vi.fn(),
    saveFinalReviewScores: vi.fn(),
    saveFinalReviewNotes: vi.fn(),
  },
}));

import { api } from '@/lib/api';

const NOTHING_CHANGED = 'Nothing to save yet — no score has changed.';

function home(student_id: string, [product, team, scrum]: number[], notes: string | null = null): ApiFinalReviewScoreRow {
  return { student_id, role: 'home', product, team, scrum, overall: null, notes };
}

function overall(role: 'review' | 'instructor', student_id: string, score: number, notes: string | null = null) {
  return { student_id, role, product: null, team: null, scrum: null, overall: score, notes };
}

/** Every score saved, no two alike. */
const allScores = (): ApiFinalReviewScoreRow[] => [
  home('ann', [2.1, 2.2, 2.3], 'Ann leads standup'),
  home('bo', [3.1, 3.2, 3.3]),
  overall('review', 'ann', 2.4),
  overall('review', 'bo', 3.4, 'Bo wrote the parser'),
  overall('instructor', 'ann', 2.5),
  overall('instructor', 'bo', 3.5),
];

/** What the API holds: every read answers with it as it is at that moment. */
let stored: ApiFinalReviewDetail;

function review(overrides: Partial<ApiFinalReviewDetail> = {}): ApiFinalReviewDetail {
  return {
    project: { project_id: 'proj-1', name: 'Team Alpha', final_review_at: '2026-12-01T12:00:00Z' },
    review_zoom_url: null,
    review_period_open: true,
    home_ta: { user_id: 'ta-home', name: 'Hana Ito' },
    review_ta: { user_id: 'ta-review', name: 'Raj Rao' },
    members: [
      { user_id: 'ann', name: 'Ann Lee', email: 'ann@ucsc.edu' },
      { user_id: 'bo', name: 'Bo Ng', email: 'bo@ucsc.edu' },
    ],
    scores: allScores(),
    notes: null,
    viewer_role: 'instructor',
    ...overrides,
  };
}

/** Someone else's save, or this page's own once the API has taken it. */
function store(row: ApiFinalReviewScoreRow) {
  stored.scores = [
    ...stored.scores.filter((s) => s.role !== row.role || s.student_id !== row.student_id),
    row,
  ];
}

async function open(overrides: Partial<ApiFinalReviewDetail> = {}): Promise<UserEvent> {
  stored = review(overrides);
  render(
    <MemoryRouter initialEntries={['/reviews/proj-1']}>
      <Routes>
        <Route path="/reviews/:projectId" element={<FinalReviewDetail />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'Team Alpha' });
  return userEvent.setup();
}

const score = (name: string) => screen.getByRole('spinbutton', { name });
const box = (name: string) => screen.getByRole('textbox', { name });
const button = (name: string) => screen.getByRole('button', { name });

async function fill(user: UserEvent, input: HTMLElement, value: string) {
  await user.clear(input);
  if (value) await user.type(input, value);
}

/** A student's row, left to right: what each input holds, or the text where there is none. */
function cells(student: string): string[] {
  const row = screen.getAllByRole('row').find((r) => within(r).queryByText(student));
  return within(row!).getAllByRole('cell').slice(1).map((cell) => cell.querySelector('input')?.value ?? cell.textContent);
}

/** The score saves, in order: the role and its entries. */
const sentScores = () => vi.mocked(api.saveFinalReviewScores).mock.calls.map(([, role, entries]) => [role, entries]);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getFinalReviewDetail).mockImplementation(async () => structuredClone(stored));
  vi.mocked(api.saveFinalReviewScores).mockImplementation(async (projectId, role: FinalReviewScoreRole, entries) => {
    for (const { student_id, product = null, team = null, scrum = null, overall: one = null, notes = null } of entries) {
      store({ student_id, role, product, team, scrum, overall: one, notes });
    }
    // A cleared row is deleted.
    stored.scores = stored.scores.filter((s) => s.product !== null || s.overall !== null);
    return { message: 'Scores saved', project_id: projectId, role, saved: entries.length };
  });
  vi.mocked(api.saveFinalReviewNotes).mockImplementation(async (projectId, content, template_version) => {
    stored.notes = { content, template_version };
    return { message: 'Notes saved', project_id: projectId, notes: stored.notes };
  });
});

describe('FinalReviewDetail: a save sends only the rows that changed', () => {
  it("sends the instructor's one new score, and no TA's", async () => {
    const user = await open();
    await fill(user, score('Instructor overall for Bo Ng'), '5');
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(api.saveFinalReviewScores).toHaveBeenCalledExactlyOnceWith('proj-1', 'instructor', [
      { student_id: 'bo', overall: 5, notes: null },
    ]);
  });

  it("sends one TA row the instructor corrects, under that TA's role and with its note", async () => {
    const user = await open();
    await fill(user, score('team for Ann Lee'), '4');
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(api.saveFinalReviewScores).toHaveBeenCalledExactlyOnceWith('proj-1', 'home', [
      { student_id: 'ann', product: 2.1, team: 4, scrum: 2.3, notes: 'Ann leads standup' },
    ]);
  });

  it('sends a row when only its note changed', async () => {
    const user = await open({ viewer_role: 'review' });
    await fill(user, box('Note for Bo Ng'), 'Bo wrote the lexer');
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(api.saveFinalReviewScores).toHaveBeenCalledExactlyOnceWith('proj-1', 'review', [
      { student_id: 'bo', overall: 3.4, notes: 'Bo wrote the lexer' },
    ]);
  });

  it('sends nothing, and says so, when the scores are back as they were', async () => {
    const user = await open();
    await fill(user, score('product for Bo Ng'), '4');
    await fill(user, score('product for Bo Ng'), '3.1');
    await user.click(button('Save scores'));

    expect(await screen.findByRole('alert')).toHaveTextContent(NOTHING_CHANGED);
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
  });

  it('saves the notes alone, and says so, when Save all finds no changed score', async () => {
    const user = await open();
    await fill(user, score('Review overall for Ann Lee'), '2.4');
    await user.type(box('Closing comments'), 'Strong demo');
    await user.click(button('Save all'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Scores: nothing to save yet — no score has changed.',
    );
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
    expect(api.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith('proj-1', { comments: 'Strong demo' }, 1);
  });

  it('compares with what reached the API when a save stops halfway', async () => {
    const user = await open();
    const save = vi.mocked(api.saveFinalReviewScores).getMockImplementation()!;
    vi.mocked(api.saveFinalReviewScores)
      .mockImplementationOnce(save)
      .mockRejectedValueOnce(new Error('Failed to save scores'));
    await fill(user, score('product for Ann Lee'), '4');
    await fill(user, score('Instructor overall for Bo Ng'), '5');
    await user.click(button('Save scores'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to save scores');

    // The 4 was saved, so putting the 2.1 back is a change.
    vi.mocked(api.saveFinalReviewScores).mockClear();
    await fill(user, score('product for Ann Lee'), '2.1');
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['home', [{ student_id: 'ann', product: 2.1, team: 2.2, scrum: 2.3, notes: 'Ann leads standup' }]],
      ['instructor', [{ student_id: 'bo', overall: 5, notes: null }]],
    ]);
  });
});

describe('FinalReviewDetail: saving the notes leaves the scores being typed', () => {
  const withoutAnn = () => allScores().filter((s) => s.role !== 'home' || s.student_id !== 'ann');

  it('keeps a half-typed row, and still holds back its save', async () => {
    const user = await open({ scores: withoutAnn() });
    await user.type(score('product for Ann Lee'), '4');
    expect(screen.getByRole('status')).toHaveTextContent('1 student incomplete');
    await user.type(box('Closing comments'), 'Strong demo');
    await user.click(button('Save notes'));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save notes' })).toBeNull());
    expect(api.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith('proj-1', { comments: 'Strong demo' }, 1);
    expect(cells('Ann Lee')).toEqual(['4', '', '', '2.4', '2.5', '']);
    expect(box('Closing comments')).toHaveValue('Strong demo');
    expect(screen.getByRole('status')).toHaveTextContent('1 student incomplete');
    expect(button('Save scores')).toBeDisabled();
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
  });

  it("doesn't send back a score someone else saved in the meantime", async () => {
    const user = await open({ scores: withoutAnn() });
    await user.type(score('product for Ann Lee'), '4');
    await user.type(box('Closing comments'), 'Strong demo');
    store(overall('review', 'bo', 4.8, 'Raj changed his mind'));
    await user.click(button('Save notes'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save notes' })).toBeNull());

    await user.type(score('team for Ann Lee'), '4.1');
    await user.type(score('scrum for Ann Lee'), '4.2');
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['home', [{ student_id: 'ann', product: 4, team: 4.1, scrum: 4.2, notes: null }]],
    ]);
    expect(cells('Bo Ng')).toEqual(['3.1', '3.2', '3.3', '4.8', '3.5', '']);
  });

  it("shows the others' new scores when none is being typed", async () => {
    const user = await open();
    await user.type(box('Closing comments'), 'Strong demo');
    store(home('bo', [4.1, 4.2, 4.3]));
    await user.click(button('Save notes'));

    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    expect(cells('Bo Ng')).toEqual(['4.1', '4.2', '4.3', '3.4', '3.5', '']);
  });

  it('keeps a "Set all" score that is typed but not applied', async () => {
    const user = await open();
    await user.type(score('Set all instructor overall'), '4.5');
    await user.type(box('Closing comments'), 'Strong demo');
    await user.click(button('Save notes'));

    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    expect(score('Set all instructor overall')).toHaveValue(4.5);
  });

  it('keeps a note on a student without a score when Save all has no score to send', async () => {
    const user = await open({ viewer_role: 'review', scores: withoutAnn().filter((s) => s.student_id !== 'ann') });
    await user.type(box('Note for Ann Lee'), 'Ask about the tests');
    await user.type(box('Closing comments'), 'Strong demo');
    await user.click(button('Save all'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Scores: nothing to save yet');
    expect(box('Note for Ann Lee')).toHaveValue('Ask about the tests');
  });
});
