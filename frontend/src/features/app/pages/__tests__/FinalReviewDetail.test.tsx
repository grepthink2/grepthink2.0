/**
 * The final review page: the Meeting TA, the Review TA and the instructor score the same students,
 * often at the same time, so what each save sends is checked whole.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiFinalReviewDetail, ApiFinalReviewScoreRow, FinalReviewScoreRole } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';
import FinalReviewDetail from '../FinalReviewDetail';

vi.mock('@/lib/api', () => ({
  api: {
    getFinalReviewDetail: vi.fn(),
    saveFinalReviewScores: vi.fn(),
    saveFinalReviewNotes: vi.fn(),
    getReviewForm: vi.fn(),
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

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/reviews/proj-1']}>
      <Routes>
        <Route path="/reviews/:projectId" element={<FinalReviewDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function open(overrides: Partial<ApiFinalReviewDetail> = {}): Promise<UserEvent> {
  stored = review(overrides);
  renderPage();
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
  vi.mocked(api.getReviewForm).mockResolvedValue({ form: null, viewer_role: 'instructor', people: [], answers: [], earlier: [] });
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

describe("FinalReviewDetail: a save keeps a colleague's newer work on the same row", () => {
  const withoutAnn = () => allScores().filter((s) => s.role !== 'home' || s.student_id !== 'ann');

  it('changes only the score that was typed', async () => {
    const user = await open();
    store(home('ann', [4.1, 2.2, 2.3], 'Ann led the demo'));
    await fill(user, score('scrum for Ann Lee'), '3');
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['home', [{ student_id: 'ann', product: 4.1, team: 2.2, scrum: 3, notes: 'Ann led the demo' }]],
    ]);
  });

  it('keeps the typed score when both changed it, and the typed note', async () => {
    const user = await open({ viewer_role: 'review' });
    await fill(user, score('Review overall for Ann Lee'), '4');
    await fill(user, box('Note for Bo Ng'), 'Bo wrote the lexer');
    store(overall('review', 'ann', 1.2, 'Quiet in the demo'));
    store(overall('review', 'bo', 1.3, 'Bo was late'));
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['review', [
        { student_id: 'ann', overall: 4, notes: 'Quiet in the demo' },
        { student_id: 'bo', overall: 1.3, notes: 'Bo wrote the lexer' },
      ]],
    ]);
  });

  it("keeps a TA's note on a row that was empty when the page loaded", async () => {
    const user = await open({ scores: withoutAnn() });
    await user.type(score('product for Ann Lee'), '4');
    await user.type(score('team for Ann Lee'), '4.1');
    await user.type(score('scrum for Ann Lee'), '4.2');
    store(home('ann', [1.1, 1.2, 1.3], 'Ann led the demo'));
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['home', [{ student_id: 'ann', product: 4, team: 4.1, scrum: 4.2, notes: 'Ann led the demo' }]],
    ]);
  });

  it('holds back clearing a row that has a note by now, and shows the row as it is', async () => {
    const user = await open();
    await user.clear(score('Review overall for Ann Lee'));
    await fill(user, score('Instructor overall for Bo Ng'), '5');
    store(overall('review', 'ann', 2.4, 'Ask about the tests'));
    store(home('bo', [4.6, 4.7, 4.8]));
    await user.click(button('Save scores'));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 student blocked by a note'));
    expect(screen.getByText('Review: Ask about the tests')).toBeInTheDocument();
    expect(cells('Ann Lee')).toEqual(['2.1', '2.2', '2.3', '', '2.5', '']);
    expect(cells('Bo Ng')).toEqual(['4.6', '4.7', '4.8', '3.4', '5', '']);
    expect(button('Save scores')).toBeDisabled();
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
  });

  it('holds back a row that is incomplete now that someone cleared it', async () => {
    const user = await open({ viewer_role: 'home' });
    await fill(user, score('scrum for Ann Lee'), '3');
    stored.scores = withoutAnn();
    await user.click(button('Save scores'));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 student incomplete'));
    expect(cells('Ann Lee')).toEqual(['', '', '3', '2.4', '2.5', '']);
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
  });

  it('holds back a note whose score someone cleared', async () => {
    const user = await open({ viewer_role: 'review' });
    await user.type(box('Note for Ann Lee'), 'Quiet');
    await fill(user, score('Review overall for Bo Ng'), '4');
    stored.scores = stored.scores.filter((s) => s.role !== 'review' || s.student_id !== 'ann');
    await user.click(button('Save scores'));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 student has a note but no score'));
    expect(cells('Ann Lee')).toEqual(['2.1', '2.2', '2.3', '', '2.5', 'Quiet']);
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
  });

  it.each(['Save scores', 'Save all'])('sends nothing, and keeps the scores, when %s cannot read the review', async (name) => {
    const user = await open();
    await fill(user, score('team for Ann Lee'), '4');
    if (name === 'Save all') await user.type(box('Closing comments'), 'Strong demo');
    vi.mocked(api.getFinalReviewDetail).mockRejectedValueOnce(new Error('Failed to fetch final-review detail'));
    await user.click(button(name));

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch final-review detail');
    await waitFor(() => expect(button(name)).toBeEnabled());
    expect(cells('Ann Lee')).toEqual(['2.1', '4', '2.3', '2.4', '2.5', '']);
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
    expect(api.saveFinalReviewNotes).not.toHaveBeenCalled();
  });

  it('does the same for Save all', async () => {
    const user = await open({ notes: { content: { code_review: 'To do' }, template_version: 1 } });
    await fill(user, score('scrum for Ann Lee'), '3');
    await user.type(box('Closing comments'), 'Strong demo');
    store(home('ann', [4.1, 2.2, 2.3], 'Ann led the demo'));
    stored.notes = { content: { code_review: 'Small modules' }, template_version: 1 };
    await user.click(button('Save all'));

    expect(await screen.findByText('All changes saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['home', [{ student_id: 'ann', product: 4.1, team: 2.2, scrum: 3, notes: 'Ann led the demo' }]],
    ]);
    expect(api.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith(
      'proj-1',
      { code_review: 'Small modules', comments: 'Strong demo' },
      1,
    );
  });

  it('sends no notes either when Save all has to hold the scores back', async () => {
    const user = await open();
    await user.clear(score('Review overall for Ann Lee'));
    await user.type(box('Closing comments'), 'Strong demo');
    store(overall('review', 'ann', 2.4, 'Ask about the tests'));
    await user.click(button('Save all'));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 student blocked by a note'));
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
    expect(api.saveFinalReviewNotes).not.toHaveBeenCalled();
    expect(box('Closing comments')).toHaveValue('Strong demo');
  });

  it('never undoes a "Set all" over newer scores', async () => {
    const user = await open();
    await user.type(score('Set all instructor overall'), '1.5{Enter}');
    const read = deferred<ApiFinalReviewDetail>();
    vi.mocked(api.getFinalReviewDetail).mockReturnValueOnce(read.promise);
    await user.click(button('Save scores'));
    // What is about to be sent was decided at the click.
    expect(button('Undo')).toBeDisabled();

    vi.mocked(api.saveFinalReviewScores).mockRejectedValueOnce(new Error('Failed to save scores'));
    read.resolve(structuredClone(stored));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to save scores');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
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
});

describe('FinalReviewDetail: who may type what', () => {
  const HOME = ['product for Ann Lee', 'team for Ann Lee', 'scrum for Ann Lee', 'product for Bo Ng', 'team for Bo Ng', 'scrum for Bo Ng'];
  const names = (role: string) => screen.queryAllByRole(role).map((el) => el.getAttribute('aria-label') ?? '');
  const students = () => names('spinbutton').filter((name) => !name.startsWith('Set all'));
  const setAll = () => names('spinbutton').filter((name) => name.startsWith('Set all'));
  const notes = { content: { project_scope: 'A campus map', member_contributions: { ann: 'The API', bo: 'The UI' } }, template_version: 1 };

  it('gives the Meeting TA the three meeting scores and their own note', async () => {
    await open({ viewer_role: 'home', notes });
    expect(students()).toEqual(HOME);
    expect(setAll()).toEqual(['Set all product', 'Set all team', 'Set all scrum']);
    expect(cells('Ann Lee')).toEqual(['2.1', '2.2', '2.3', '2.4', '2.5', 'Ann leads standup']);
    expect(cells('Bo Ng')).toEqual(['3.1', '3.2', '3.3', '3.4', '3.5', '']);
    expect(screen.getByText('Review: Bo wrote the parser')).toBeInTheDocument();
    // Their two notes are the only text they can type; the worksheet is there to read.
    expect(names('textbox')).toEqual(['Note for Ann Lee', 'Note for Bo Ng']);
    expect(screen.getByText('A campus map')).toBeInTheDocument();
  });

  it('gives the Review TA the review overall, their own note and the worksheet', async () => {
    await open({ viewer_role: 'review', notes });
    expect(students()).toEqual(['Review overall for Ann Lee', 'Review overall for Bo Ng']);
    expect(setAll()).toEqual(['Set all review overall']);
    expect(cells('Ann Lee')).toEqual(['2.1', '2.2', '2.3', '2.4', '2.5', '']);
    expect(cells('Bo Ng')).toEqual(['3.1', '3.2', '3.3', '3.4', '3.5', 'Bo wrote the parser']);
    expect(screen.getByText('Meeting: Ann leads standup')).toBeInTheDocument();
    expect(box('Project scope')).toHaveValue('A campus map');
    expect(box('Ann Lee')).toHaveValue('The API');
    expect(box('Bo Ng')).toHaveValue('The UI');
  });

  it('gives the instructor every score and the worksheet', async () => {
    await open({ notes });
    expect(students()).toEqual([
      ...HOME.slice(0, 3), 'Review overall for Ann Lee', 'Instructor overall for Ann Lee',
      ...HOME.slice(3), 'Review overall for Bo Ng', 'Instructor overall for Bo Ng',
    ]);
    expect(setAll()).toHaveLength(5);
    expect(cells('Ann Lee')).toEqual(['2.1', '2.2', '2.3', '2.4', '2.5', '']);
    expect(cells('Bo Ng')).toEqual(['3.1', '3.2', '3.3', '3.4', '3.5', '']);
    expect(box('Project scope')).toHaveValue('A campus map');
    expect(box('Bo Ng')).toHaveValue('The UI');
  });

  it('lets any other TA read it all and type nothing', async () => {
    await open({ viewer_role: 'ta', notes });
    expect(screen.queryAllByRole('spinbutton')).toEqual([]);
    expect(screen.queryAllByRole('textbox')).toEqual([]);
    expect(cells('Ann Lee')).toEqual(['2.1', '2.2', '2.3', '2.4', '2.5']);
    expect(cells('Bo Ng')).toEqual(['3.1', '3.2', '3.3', '3.4', '3.5']);
    expect(screen.getByText('Meeting: Ann leads standup')).toBeInTheDocument();
    expect(screen.getByText('Review: Bo wrote the parser')).toBeInTheDocument();
    expect(screen.getByText('A campus map')).toBeInTheDocument();
    expect(screen.getByText('The API')).toBeInTheDocument();
  });

  it('names every score in its own cell, for a phone, where the headings are gone', async () => {
    await open();
    const labels = (row: HTMLElement) => [...row.querySelectorAll('[data-label]')].map((cell) => cell.getAttribute('data-label'));
    // "Set all", the two students and the average, under the two rows of headings.
    const rows = screen.getAllByRole('row').slice(2);
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(labels(row)).toEqual(['Product', 'Team', 'Scrum', 'Review TA', 'Instructor']);
  });
});

describe('FinalReviewDetail: what a score may be', () => {
  it('holds back a meeting row until all three scores are in', async () => {
    const user = await open({ viewer_role: 'home', scores: [] });
    await user.type(score('team for Bo Ng'), '4');
    expect(screen.getByRole('status')).toHaveTextContent('1 student incomplete');
    expect(score('product for Bo Ng')).toBeInvalid();
    expect(score('team for Bo Ng')).toBeValid();
    expect(score('scrum for Bo Ng')).toBeInvalid();
    expect(score('product for Ann Lee')).toBeValid();
    expect(button('Save scores')).toBeDisabled();

    await user.type(score('product for Bo Ng'), '3');
    expect(screen.getByRole('status')).toHaveTextContent('1 student incomplete');
    expect(score('scrum for Bo Ng')).toBeInvalid();
    expect(button('Save scores')).toBeDisabled();

    await user.type(score('scrum for Bo Ng'), '2');
    expect(score('scrum for Bo Ng')).toBeValid();
    expect(button('Save scores')).toBeEnabled();
  });

  it.each([
    ['scrum for Ann Lee', '6', 'Scores for Ann Lee must be between 1.0 and 5.0.'],
    ['Instructor overall for Bo Ng', '0.9', 'Overall for Bo Ng must be between 1.0 and 5.0.'],
  ])('sends nothing when %s is %s, until it is put right', async (name, value, message) => {
    const user = await open();
    // A good score beside the bad one waits too.
    await fill(user, score('Review overall for Ann Lee'), '4');
    await fill(user, score(name), value);
    await user.click(button('Save scores'));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
    expect(score(name)).toHaveValue(Number(value));

    await fill(user, score(name), '3');
    await user.click(button('Save scores'));
    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('rounds to a tenth, and takes 1 and 5 themselves', async () => {
    const user = await open();
    await fill(user, score('product for Bo Ng'), '4.26');
    await fill(user, score('Review overall for Ann Lee'), '1.84');
    await fill(user, score('Instructor overall for Ann Lee'), '1');
    await fill(user, score('Instructor overall for Bo Ng'), '5');
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['home', [{ student_id: 'bo', product: 4.3, team: 3.2, scrum: 3.3, notes: null }]],
      ['review', [{ student_id: 'ann', overall: 1.8, notes: null }]],
      ['instructor', [
        { student_id: 'ann', overall: 1, notes: null },
        { student_id: 'bo', overall: 5, notes: null },
      ]],
    ]);
  });
});

describe('FinalReviewDetail: the team averages', () => {
  it('averages each column over the students who have that score, as saved', async () => {
    const user = await open({
      members: [...review().members, { user_id: 'cy', name: 'Cy Young', email: 'cy@ucsc.edu' }],
      scores: [
        home('ann', [2.1, 2.2, 2.3]),
        home('bo', [3.2, 3.4, 3.6]),
        overall('review', 'ann', 1.5),
        overall('review', 'bo', 2.4),
        overall('review', 'cy', 4.8),
      ],
    });
    expect(cells('Team average (saved)').slice(0, 5)).toEqual(['2.7', '2.8', '3.0', '2.9', '–']);

    await fill(user, score('product for Ann Lee'), '5');
    expect(cells('Team average (saved)')[0]).toBe('2.7');
  });
});

describe('FinalReviewDetail: Set all', () => {
  it.each([
    ['product', 'product for Ann Lee', 0, 'Product'],
    ['team', 'team for Ann Lee', 1, 'Team'],
    ['scrum', 'scrum for Ann Lee', 2, 'Scrum'],
    ['review overall', 'Review overall for Ann Lee', 3, 'Review overall'],
    ['instructor overall', 'Instructor overall for Ann Lee', 4, 'Instructor overall'],
  ])('fills the %s column on Apply, and Undo puts back what each student had', async (column, annsInput, at, label) => {
    const user = await open();
    await fill(user, score(annsInput), '4.9');
    const ann = cells('Ann Lee');
    const bo = cells('Bo Ng');
    const withScore = (row: string[]) => row.map((cell, i) => (i === at ? '1.5' : cell));

    await user.type(score(`Set all ${column}`), '1.5');
    expect(cells('Bo Ng')).toEqual(bo);
    await user.click(button(`Apply to ${column} column`));
    expect(cells('Ann Lee')).toEqual(withScore(ann));
    expect(cells('Bo Ng')).toEqual(withScore(bo));
    expect(screen.getByText(`${label} applied to everyone.`)).toBeInTheDocument();

    await user.click(button('Undo'));
    expect(cells('Ann Lee')).toEqual(ann);
    expect(cells('Bo Ng')).toEqual(bo);
    expect(ann[at]).toBe('4.9');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('takes Undo away once a score in that column is edited, not one in another', async () => {
    const user = await open();
    await user.type(score('Set all team'), '1.5{Enter}');
    await fill(user, score('product for Ann Lee'), '4');
    expect(button('Undo')).toBeInTheDocument();
    await fill(user, score('team for Bo Ng'), '4');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();

    await user.type(score('Set all review overall'), '1.6{Enter}');
    await fill(user, score('Instructor overall for Ann Lee'), '4');
    expect(button('Undo')).toBeInTheDocument();
    await fill(user, score('Review overall for Bo Ng'), '4');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('FinalReviewDetail: clearing a saved score', () => {
  it('sends nulls for the row that was cleared', async () => {
    const user = await open();
    for (const field of ['product', 'team', 'scrum']) await user.clear(score(`${field} for Bo Ng`));
    await user.clear(score('Review overall for Ann Lee'));
    await user.click(button('Save scores'));

    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['home', [{ student_id: 'bo', product: null, team: null, scrum: null, notes: null }]],
      ['review', [{ student_id: 'ann', overall: null, notes: null }]],
    ]);
  });

  it('is blocked by a note on the row until the note goes too', async () => {
    const user = await open({ viewer_role: 'home' });
    for (const field of ['product', 'team', 'scrum']) await user.clear(score(`${field} for Ann Lee`));
    expect(screen.getByRole('status')).toHaveTextContent('1 student blocked by a note');
    expect(screen.getByText('Clear blocked: remove or save the note first')).toBeInTheDocument();
    expect(button('Save scores')).toBeDisabled();

    await user.clear(box('Note for Ann Lee'));
    await user.click(button('Save scores'));
    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['home', [{ student_id: 'ann', product: null, team: null, scrum: null, notes: null }]],
    ]);
  });

  it('tells an instructor whose note is in the way', async () => {
    const user = await open();
    await user.clear(score('Review overall for Bo Ng'));
    expect(screen.getByRole('status')).toHaveTextContent('1 student blocked by a note');
    expect(
      screen.getByText("A Review TA note exists on this row — its scores can't be cleared from here."),
    ).toBeInTheDocument();
    expect(button('Save scores')).toBeDisabled();

    await fill(user, score('Review overall for Bo Ng'), '3.4');
    for (const field of ['product', 'team', 'scrum']) await user.clear(score(`${field} for Ann Lee`));
    expect(
      screen.getByText("A Meeting TA note exists on this row — its scores can't be cleared from here."),
    ).toBeInTheDocument();
  });
});

describe('FinalReviewDetail: a note on a student with no score', () => {
  const bosOnly = () => allScores().filter((s) => s.student_id === 'bo');

  it('holds the scores back, and keeps the note, until the student has a score', async () => {
    const user = await open({ viewer_role: 'review', scores: bosOnly() });
    await user.type(box('Note for Ann Lee'), 'Ask about the tests');
    await fill(user, score('Review overall for Bo Ng'), '4');
    expect(screen.getByRole('status')).toHaveTextContent('1 student has a note but no score');
    expect(score('Review overall for Ann Lee')).toBeInvalid();
    expect(score('Review overall for Bo Ng')).toBeValid();
    expect(button('Save scores')).toBeDisabled();

    // The worksheet can still be saved on its own.
    await user.type(box('Closing comments'), 'Strong demo');
    expect(screen.queryByRole('button', { name: 'Save all' })).toBeNull();
    await user.click(button('Save notes'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save notes' })).toBeNull());
    expect(box('Note for Ann Lee')).toHaveValue('Ask about the tests');
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();

    await user.type(score('Review overall for Ann Lee'), '3');
    await user.click(button('Save scores'));
    expect(await screen.findByText('Scores saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([
      ['review', [
        { student_id: 'ann', overall: 3, notes: 'Ask about the tests' },
        { student_id: 'bo', overall: 4, notes: 'Bo wrote the parser' },
      ]],
    ]);
  });

  it('lets the save through once the notes are emptied', async () => {
    const user = await open({ viewer_role: 'home', scores: [] });
    await user.type(box('Note for Ann Lee'), 'Late twice');
    await user.type(box('Note for Bo Ng'), 'Missed a demo');
    expect(screen.getByRole('status')).toHaveTextContent('2 students have a note but no score');
    expect(button('Save scores')).toBeDisabled();

    await user.clear(box('Note for Ann Lee'));
    expect(screen.getByRole('status')).toHaveTextContent('1 student has a note but no score');
    for (const field of ['product', 'team', 'scrum']) {
      expect(score(`${field} for Ann Lee`)).toBeValid();
      expect(score(`${field} for Bo Ng`)).toBeInvalid();
    }
    await fill(user, box('Note for Bo Ng'), ' ');
    expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes');
    expect(button('Save scores')).toBeEnabled();
  });

  it("goes by the viewer's own score, and gives a half-typed or cleared row its own reason", async () => {
    // Ann has both TAs' scores, but none from the instructor.
    const user = await open({ scores: allScores().filter((s) => s.role !== 'instructor' || s.student_id !== 'ann') });
    await user.type(box('Note for Ann Lee'), 'Spoke for the team');
    expect(score('Instructor overall for Ann Lee')).toBeInvalid();
    await user.type(box('Note for Bo Ng'), 'Quiet');
    expect(score('Instructor overall for Bo Ng')).toBeValid();
    await user.clear(score('scrum for Bo Ng'));
    expect(screen.getByRole('status')).toHaveTextContent(/^1 student incomplete · 1 student has a note but no score$/);

    await user.clear(score('Instructor overall for Bo Ng'));
    expect(screen.getByRole('status')).toHaveTextContent(
      /^1 student incomplete · 1 student blocked by a note · 1 student has a note but no score$/,
    );
  });
});

describe('FinalReviewDetail: Save all', () => {
  it('sends the scores, then the notes', async () => {
    const user = await open();
    await fill(user, score('Instructor overall for Ann Lee'), '4');
    await user.type(box('Closing comments'), 'Strong demo');
    await user.click(button('Save all'));

    expect(await screen.findByText('All changes saved')).toBeInTheDocument();
    expect(sentScores()).toEqual([['instructor', [{ student_id: 'ann', overall: 4, notes: null }]]]);
    expect(api.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith('proj-1', { comments: 'Strong demo' }, 1);
    expect(vi.mocked(api.saveFinalReviewScores).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.saveFinalReviewNotes).mock.invocationCallOrder[0],
    );
  });

  it('keeps the typed notes, and offers only them again, when just the notes fail', async () => {
    const user = await open();
    vi.mocked(api.saveFinalReviewNotes).mockRejectedValueOnce(new Error('Notes content must be an object'));
    await fill(user, score('Instructor overall for Ann Lee'), '4');
    await user.type(box('Closing comments'), 'Strong demo');
    await user.click(button('Save all'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Notes content must be an object');
    await waitFor(() => expect(button('Save notes')).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Save scores' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save all' })).toBeNull();
    expect(box('Closing comments')).toHaveValue('Strong demo');
    expect(cells('Ann Lee')).toEqual(['2.1', '2.2', '2.3', '2.4', '4', '']);
  });
});

describe('FinalReviewDetail: the worksheet', () => {
  it('is sent trimmed, whole, with each contribution under its student', async () => {
    const user = await open({
      viewer_role: 'review',
      notes: {
        content: {
          project_scope: 'A campus map',
          demo: 'Login failed twice',
          rubric_2025: 'From an older worksheet',
          member_contributions: { ann: 'The API', bo: 'The UI' },
        },
        template_version: 1,
      },
    });
    await user.clear(box('Demo walkthrough'));
    await user.type(box('Code review'), '  Small modules  ');
    await fill(user, box('Ann Lee'), ' The parser ');
    await user.click(button('Save notes'));

    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    expect(api.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith(
      'proj-1',
      {
        project_scope: 'A campus map',
        code_review: 'Small modules',
        rubric_2025: 'From an older worksheet',
        member_contributions: { ann: 'The parser', bo: 'The UI' },
      },
      1,
    );
    expect(api.saveFinalReviewScores).not.toHaveBeenCalled();
  });

  /** Someone else's save of the worksheet. */
  const othersSave = (content: Record<string, unknown>) => {
    stored.notes = { content, template_version: 1 };
  };
  const worksheet = (content: Record<string, unknown>) => ({ notes: { content, template_version: 1 } });

  it('keeps what someone else wrote in other fields since the page loaded', async () => {
    const user = await open(worksheet({ demo: 'Login failed twice', code_review: 'To do' }));
    await user.type(box('Closing comments'), 'Strong demo');
    await user.clear(box('Demo walkthrough'));
    othersSave({ demo: 'Login failed twice', code_review: 'Small modules', testing: 'Unit tests only' });
    await user.click(button('Save notes'));

    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    expect(api.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith(
      'proj-1',
      { code_review: 'Small modules', testing: 'Unit tests only', comments: 'Strong demo' },
      1,
    );
    expect(box('Code review')).toHaveValue('Small modules');
  });

  it("keeps someone else's contribution for another student, and a former member's", async () => {
    const user = await open(worksheet({ member_contributions: { ann: 'The API', cy: 'The first logo' } }));
    await fill(user, box('Ann Lee'), 'The parser');
    othersSave({ member_contributions: { ann: 'The API', bo: 'The UI', cy: 'The first logo' } });
    await user.click(button('Save notes'));

    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    expect(api.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith(
      'proj-1',
      { member_contributions: { ann: 'The parser', bo: 'The UI', cy: 'The first logo' } },
      1,
    );
  });

  it("removes a student's emptied contribution", async () => {
    const user = await open(worksheet({ demo: 'Login failed twice', member_contributions: { bo: 'The UI' } }));
    await user.clear(box('Bo Ng'));
    await user.click(button('Save notes'));

    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    expect(api.saveFinalReviewNotes).toHaveBeenCalledExactlyOnceWith('proj-1', { demo: 'Login failed twice' }, 1);
  });

  it.each([
    ['Save notes', false],
    ['Save all', true],
  ])('takes no more typing while %s runs', async (name, withScore) => {
    const user = await open();
    if (withScore) await fill(user, score('Instructor overall for Ann Lee'), '4');
    await user.type(box('Closing comments'), 'Strong demo');
    const saved = deferred<Awaited<ReturnType<typeof api.saveFinalReviewNotes>>>();
    vi.mocked(api.saveFinalReviewNotes).mockReturnValueOnce(saved.promise);
    await user.click(button(name));

    // What is typed now would be gone once the page shows what was saved.
    await waitFor(() => expect(api.saveFinalReviewNotes).toHaveBeenCalledTimes(1));
    expect(box('Closing comments')).toBeDisabled();
    expect(box('Ann Lee')).toBeDisabled();
    saved.resolve({
      message: 'Notes saved', project_id: 'proj-1', notes: { content: { comments: 'Strong demo' }, template_version: 1 },
    });
    await waitFor(() => expect(box('Closing comments')).toBeEnabled());
  });

  it("keeps someone else's text through Save all, also when the first try fails", async () => {
    const user = await open(worksheet({ code_review: 'To do' }));
    vi.mocked(api.saveFinalReviewNotes).mockRejectedValueOnce(new Error('Failed to save notes'));
    await fill(user, score('Instructor overall for Ann Lee'), '4');
    await user.type(box('Closing comments'), 'Strong demo');
    othersSave({ code_review: 'Small modules' });
    await user.click(button('Save all'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to save notes');
    await user.click(await screen.findByRole('button', { name: 'Save notes' }));

    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    const whole = ['proj-1', { code_review: 'Small modules', comments: 'Strong demo' }, 1];
    expect(vi.mocked(api.saveFinalReviewNotes).mock.calls).toEqual([whole, whole]);
  });

  it.each([
    ['Save notes', false],
    ['Save all', true],
  ])('sends no notes, and keeps them, when %s cannot read the review first', async (name, withScore) => {
    const user = await open();
    if (withScore) await fill(user, score('Instructor overall for Ann Lee'), '4');
    await user.type(box('Closing comments'), 'Strong demo');
    // Save all reads it for the scores before it does for the notes.
    if (withScore) vi.mocked(api.getFinalReviewDetail).mockResolvedValueOnce(structuredClone(stored));
    vi.mocked(api.getFinalReviewDetail).mockRejectedValueOnce(new Error('Failed to fetch final-review detail'));
    await user.click(button(name));

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch final-review detail');
    await waitFor(() => expect(button('Save notes')).toBeEnabled());
    expect(api.saveFinalReviewNotes).not.toHaveBeenCalled();
    expect(box('Closing comments')).toHaveValue('Strong demo');
    expect(sentScores()).toEqual(withScore ? [['instructor', [{ student_id: 'ann', overall: 4, notes: null }]]] : []);
  });

  it('compares with what was saved when reading it back fails', async () => {
    const user = await open(worksheet({ demo: 'Login failed twice' }));
    await fill(user, box('Demo walkthrough'), 'All of it worked');
    othersSave({ demo: 'Login failed twice', code_review: 'Small modules' });
    vi.mocked(api.getFinalReviewDetail)
      .mockResolvedValueOnce(structuredClone(stored))
      .mockRejectedValueOnce(new Error('Failed to fetch final-review detail'));
    await user.click(button('Save notes'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch final-review detail');
    expect(box('Code review')).toHaveValue('Small modules');
    expect(screen.queryByRole('button', { name: 'Save notes' })).toBeNull();

    await fill(user, box('Demo walkthrough'), 'Login failed twice');
    await user.click(button('Save notes'));
    expect(await screen.findByText('Notes saved')).toBeInTheDocument();
    expect(api.saveFinalReviewNotes).toHaveBeenLastCalledWith(
      'proj-1',
      { demo: 'Login failed twice', code_review: 'Small modules' },
      1,
    );
  });
});

describe('FinalReviewDetail: a load that fails', () => {
  it("says so, with the API's message", async () => {
    vi.mocked(api.getFinalReviewDetail).mockRejectedValue(new Error('Project not found'));
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Unable to load' })).toBeInTheDocument();
    expect(screen.getByText('Project not found')).toBeInTheDocument();
  });
});

describe('FinalReviewDetail: the save bar comes and goes', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => {
    vi.useRealTimers();
    motion.restore();
  });
  const bar = () => document.querySelector('.frd__savebar');
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  /** Saves a score, and stops the clock with "Scores saved" just on screen. */
  async function saveOne() {
    const user = await open();
    await fill(user, score('Instructor overall for Bo Ng'), '5');
    expect(bar()).toHaveTextContent('Unsaved changes');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => button('Save scores').click());
    await wait(0);
    expect(screen.getByText('Scores saved')).toBeInTheDocument();
  }
  const type = async (input: HTMLElement, value: string) => {
    vi.useRealTimers();
    await fill(userEvent.setup(), input, value);
  };

  it('holds its place on the page while there is nothing to save, only for those who can', async () => {
    await open();
    expect(bar()).toBeNull();
    expect(document.querySelector('.frd__savebar-place')).toBeInTheDocument();
  });

  it('has no place for a TA who only reads', async () => {
    await open({ viewer_role: 'ta' });
    expect(document.querySelector('.frd__savebar-place')).toBeNull();
  });

  it('says saved for 2.5 seconds from when its check has drawn, then leaves saying it', async () => {
    await saveOne();
    // The check is still drawing: its time has not begun.
    await wait(5000);
    expect(bar()).not.toHaveAttribute('inert');
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await motion.finish();
    await wait(2400);
    expect(bar()).not.toHaveAttribute('inert');
    await wait(200);
    expect(bar()).toHaveAttribute('inert');
    expect(bar()).toHaveTextContent('Scores saved');
    await motion.finish();
    expect(bar()).toBeNull();
  });

  it('stays, and offers to save again, when a row changes before it has gone', async () => {
    await saveOne();
    await motion.finish();
    await wait(1000);
    await type(score('Instructor overall for Ann Lee'), '4');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await wait(5000);
    expect(bar()).not.toHaveAttribute('inert');
    expect(screen.getByRole('status')).toHaveTextContent('Unsaved changes');
    expect(button('Save scores')).toBeEnabled();
  });

  it('comes back at once when a row changes as it leaves', async () => {
    await saveOne();
    await motion.finish();
    await wait(2600);
    expect(bar()).toHaveAttribute('inert');
    await type(score('Instructor overall for Ann Lee'), '4');
    expect(bar()).not.toHaveAttribute('inert');
    await motion.finish();
    expect(button('Save scores')).toBeEnabled();
  });
});
