import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ApiDocumentStory, ApiSprintReportBody, ApiTestReportBody } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { PreviewProvider } from '@/lib/previewContext';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';
import ChecksPanel from '../components/ChecksPanel';
import DocumentsTab from '../components/DocumentsTab';
import DocumentUnavailable from '../components/DocumentUnavailable';
import EditableList from '../components/EditableList';
import RevisionsDrawer from '../components/RevisionsDrawer';
import StoryPicker from '../components/StoryPicker';
import TestReportEditor from '../components/TestReportEditor';
import DocumentPage from '../pages/DocumentPage';
import { DOCUMENT_CHANGED, STORY_NOT_IN_PROJECT } from '../hooks/useDocument';
import type { DocumentCheck } from '../utils/checks';
import { storyLookup } from '../utils/storyRefs';
import { makeDocument, makeRevisionEntry, makeSlot, makeSprint, releaseSummaryDerived, testReportDerived } from './fixtures';

vi.mock('@/lib/api', () => ({
  api: {
    getDocument: vi.fn(),
    saveDocument: vi.fn(),
    finalizeDocument: vi.fn(),
    deleteDocument: vi.fn(),
    getDocumentRevisions: vi.fn(),
    getDocumentStories: vi.fn(),
    getProjectDocuments: vi.fn(),
    createDocument: vi.fn(),
  },
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
const { api } = await import('@/lib/api');

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
});
afterEach(() => motion.restore());

const inert = (el: Element | null) => el?.closest('[inert]') ?? null;
/** What arrived by a stagger: those moves start from no opacity. */
const arrivals = () => motion.played.filter(({ frames }) => frames[0]?.opacity === 0).map(({ el }) => el);

const boardStory = (over: Partial<ApiDocumentStory> = {}): ApiDocumentStory => ({
  id: 's1', key: 'US-1', title: 'Trail search', acceptance_criteria: ['Finds a trail'],
  sprint_id: 'sp1', sprint_name: 'Sprint 1', completed: true, ...over,
});

describe('a document that is not here', () => {
  it('has the slug cross its foot, and a refusal has not', () => {
    const { rerender } = render(<MemoryRouter><DocumentUnavailable reason="not_found" /></MemoryRouter>);
    expect(document.querySelector('.gt-slug')).not.toBeNull();
    rerender(<MemoryRouter><DocumentUnavailable reason="forbidden" /></MemoryRouter>);
    expect(document.querySelector('.gt-slug')).toBeNull();
  });
});

describe('the Documents tab', () => {
  const slots = [
    makeSlot({ title: 'Sprint 1 report', sprint: makeSprint({ id: 'sp1' }) }),
    makeSlot({ title: 'Sprint 2 report' }),
    makeSlot({ kind: 'release_summary', title: 'Release summary', sprint: null }),
  ];
  const page = (visit: string, shown = true) => (
    <MemoryRouter><main key={visit}>{shown && <DocumentsTab projectId="p1" canStart />}</main></MemoryRouter>
  );

  it('brings its rows in turn, across both tables, once per visit to the board', async () => {
    vi.mocked(api.getProjectDocuments).mockResolvedValue({ documents: slots });
    const { rerender } = render(page('first'));
    await screen.findByRole('table', { name: 'Sprint documents' });
    expect(arrivals().map((row) => row.querySelector('th')?.textContent)).toEqual([
      expect.stringContaining('Sprint 1 report'), expect.stringContaining('Sprint 2 report'), 'Release summary',
    ]);

    // Another of the board's tabs and back: the list is read again, and is simply there.
    motion.played.length = 0;
    rerender(page('first', false));
    rerender(page('first'));
    await screen.findByRole('table', { name: 'Sprint documents' });
    expect(arrivals()).toEqual([]);

    rerender(page('second'));
    await screen.findByRole('table', { name: 'Sprint documents' });
    expect(arrivals()).toHaveLength(3);
  });

  it('folds a refusal out with its words when it is dismissed', async () => {
    vi.mocked(api.getProjectDocuments).mockResolvedValue({ documents: slots });
    vi.mocked(api.createDocument).mockRejectedValue(new ApiError(500, 'The database is away', 'x'));
    render(page('refusal'));
    await userEvent.click(await screen.findByRole('button', { name: 'Start Release summary' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The database is away');
    await motion.finish();
    await userEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }));
    expect(inert(alert)).not.toBeNull();
    expect(alert).toHaveTextContent('The database is away');
    await motion.finish();
    expect(alert).not.toBeInTheDocument();
  });
});

describe('the checks', () => {
  const warning = (message: string): DocumentCheck => ({ id: 'reason:start:a', severity: 'warning', message });
  const line = (words: string) => screen.queryByText(words, { exact: false, selector: 'span' });

  it('changes a check’s words in place as they are typed, and folds it out before the list says all pass', async () => {
    const { rerender } = render(<ChecksPanel checks={[warning('“P” has no reason')]} />);
    const item = screen.getByRole('listitem');
    rerender(<ChecksPanel checks={[warning('“Pa” has no reason')]} />);
    expect(screen.getAllByRole('listitem')).toEqual([item]);
    expect(item).toHaveTextContent('“Pa” has no reason');
    expect(item).not.toHaveAttribute('data-folding');

    rerender(<ChecksPanel checks={[]} />);
    expect(inert(line('“Pa” has no reason'))).not.toBeNull();
    expect(screen.queryByText(/Every check passes/)).toBeNull();
    await motion.finish();
    expect(line('“Pa” has no reason')).toBeNull();
    expect(screen.getByText(/Every check passes/)).toBeInTheDocument();
  });
});

describe('a list a team edits', () => {
  interface Row { id: string; text: string }
  let next = 0;
  let reload: (rows: Row[]) => void;
  function Harness({ initial }: { initial: string[] }) {
    const [rows, setRows] = useState<Row[]>(initial.map((text) => ({ id: text, text })));
    reload = setRows;
    return (
      <EditableList
        label="Things"
        items={rows}
        itemKey={(r) => r.id}
        itemName={(r) => r.text || 'new'}
        editable
        onChange={setRows}
        max={9}
        newItem={() => ({ id: `new-${(next += 1)}`, text: '' })}
        addLabel="Add"
        emptyText="Nothing yet."
        renderItem={(r) => <input aria-label={`Text of ${r.text || 'new'}`} defaultValue={r.text} />}
      />
    );
  }
  // jsdom lays nothing out: a row is 100px tall, at its place among the rows.
  let box: ReturnType<typeof vi.spyOn>;
  let rects: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
      const at = [...document.querySelectorAll('[data-reorder-id]')].indexOf(this);
      return new DOMRect(0, Math.max(at, 0) * 100, 300, 100);
    });
    rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
  });
  afterEach(() => {
    box.mockRestore();
    rects.mockRestore();
  });
  const item = (id: string) => document.querySelector<HTMLElement>(`[data-reorder-id="${id}"]`);
  const glides = () => motion.played.filter(({ frames }) => frames[0]?.translate).map(({ el, frames }) => [(el as HTMLElement).dataset.reorderId, frames[0].translate]);

  it('keeps a removed item, inert, until it has folded, with the focus on the next one', async () => {
    render(<Harness initial={['one', 'two']} />);
    const field = screen.getByRole('textbox', { name: 'Text of one' });
    await userEvent.click(field);
    await userEvent.click(screen.getByRole('button', { name: 'Remove one' }));
    expect(field).toBeInTheDocument();
    expect(inert(field)).not.toBeNull();
    expect(screen.getByRole('textbox', { name: 'Text of two' })).toHaveFocus();
    await motion.finish();
    expect(field).not.toBeInTheDocument();
    expect(glides()).toEqual([]);
  });

  it('says it is empty only once the last item has gone', async () => {
    render(<Harness initial={['one']} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove one' }));
    expect(screen.queryByText('Nothing yet.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add' })).toHaveFocus();
    await motion.finish();
    expect(screen.getByText('Nothing yet.')).toBeInTheDocument();
  });

  it('unfolds a new item with the cursor in it already, and scrolls to the item only once it has its height', async () => {
    const focused = vi.spyOn(HTMLElement.prototype, 'focus');
    const scrolled = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value(this: Element) { scrolled(this); } });
    render(<Harness initial={['one']} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    const field = screen.getByRole('textbox', { name: 'Text of new' });
    expect(focused).toHaveBeenLastCalledWith({ preventScroll: true });
    focused.mockRestore();
    await act(async () => { await new Promise(requestAnimationFrame); });
    expect(scrolled).not.toHaveBeenCalled();
    expect(field).toHaveFocus();
    expect(field.closest('[data-folding]')).not.toBeNull();
    expect(screen.getByRole('textbox', { name: 'Text of one' }).closest('[data-folding]')).toBeNull();
    await motion.finish();
    expect(scrolled).toHaveBeenCalledWith(field.closest('[data-item-key]'));
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('glides a moved item past its neighbour, ringed until it rests, and then follows its button', async () => {
    const scrolled = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrolled });
    try {
      render(<Harness initial={['one', 'two', 'three']} />);
      await userEvent.click(screen.getByRole('button', { name: 'Move one down' }));
      expect(glides()).toEqual([['two', '0px 100px'], ['one', '0px -100px']]);
      expect(item('one')).toHaveClass('gt-moved');
      expect(item('two')).not.toHaveClass('gt-moved');
      expect(screen.getByRole('button', { name: 'Move one down' })).toHaveFocus();
      expect(scrolled).not.toHaveBeenCalled();
      await motion.finish();
      expect(item('one')).not.toHaveClass('gt-moved');
      expect(scrolled).toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('rings nothing when the order that changes is not this person’s move', async () => {
    render(<Harness initial={['one', 'two', 'three']} />);
    await userEvent.click(screen.getByRole('button', { name: 'Move one down' }));
    await motion.finish();
    act(() => reload(['one', 'two', 'three'].map((text) => ({ id: text, text }))));
    expect(document.querySelector('.gt-moved')).toBeNull();
  });

  it('plays nothing for a list of one, which cannot move', async () => {
    render(<Harness initial={['one']} />);
    expect(screen.getByRole('button', { name: 'Move one up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move one down' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Move one up' }));
    await userEvent.click(screen.getByRole('button', { name: 'Move one down' }));
    expect(motion.played).toEqual([]);
  });
});

describe('the story picker', () => {
  const stories = [boardStory(), boardStory({ id: 's2', key: 'US-2', title: 'Offline maps' })];
  function Picking() {
    const [left, setLeft] = useState(stories);
    return (
      <StoryPicker label="Add a story" stories={left} status="ready" onRetry={vi.fn()} onPick={(s) => setLeft((all) => all.filter((x) => x.id !== s.id))} />
    );
  }

  it('leaves with the matches it showed, and opens again with the search clear', async () => {
    render(<Picking />);
    const trigger = screen.getByRole('button', { name: 'Add a story' });
    await userEvent.click(trigger);
    const panel = screen.getByRole('dialog', { name: 'Add a story' });
    await userEvent.type(within(panel).getByRole('searchbox'), 'offline');
    await userEvent.click(within(panel).getByRole('button', { name: /US-2/ }));
    expect(inert(panel)).not.toBeNull();
    expect([...panel.querySelectorAll('.story-picker__key')].map((el) => el.textContent)).toEqual(['US-2']);
    expect(trigger).toHaveFocus();
    await motion.finish();
    expect(panel).not.toBeInTheDocument();
    await userEvent.click(trigger);
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('button', { name: /US-1/ })).toBeInTheDocument();
  });

  it('brings its stories in turn the first time only', async () => {
    render(<Picking />);
    const trigger = screen.getByRole('button', { name: 'Add a story' });
    await userEvent.click(trigger);
    expect(arrivals()).toHaveLength(2);
    motion.played.length = 0;
    await userEvent.type(screen.getByRole('searchbox'), 'o');
    await userEvent.click(trigger);
    await userEvent.click(trigger);
    expect(arrivals()).toEqual([]);
  });
});

describe('the test report', () => {
  const derived = testReportDerived({
    stories: { s1: { key: 'US-1', title: 'Trail search', acceptance_criteria: ['Finds a trail'] } },
    uncovered: [{ id: 's4', key: 'US-4', title: 'Share a trail' }],
  });
  const body: ApiTestReportBody = {
    scenarios: [{ id: 'sc1', title: 'Search', story_ids: ['s1'], steps_md: '', result: null, note: '' }], unit_tests: [], unit_tests_note: '',
  };
  function Editing() {
    const [current, setCurrent] = useState(body);
    const doc = makeDocument('test_report', { body, derived });
    const stories = [boardStory({ id: 's4', key: 'US-4', title: 'Share a trail', acceptance_criteria: ['Copies a link'] })];
    const byId = new Map(stories.map((s) => [s.id, s]));
    return (
      <TestReportEditor
        doc={doc} body={current} editable onChange={setCurrent} story={storyLookup(doc, byId)}
        board={{ status: 'ready', stories, byId, retry: vi.fn() }}
      />
    );
  }

  it('fades a story’s tag out and folds its criteria away with it', async () => {
    render(<Editing />);
    const tag = document.querySelector('[data-story-id="s1"]');
    const criterion = screen.getByText('Finds a trail');
    await userEvent.click(screen.getByRole('button', { name: 'Remove US-1 from scenario 1' }));
    expect(inert(tag)).not.toBeNull();
    expect(inert(criterion)).not.toBeNull();
    expect(screen.queryByText('No story yet.')).toBeNull();
    await motion.finish();
    expect(criterion).not.toBeInTheDocument();
    expect(screen.queryByText('From the board')).not.toBeNull(); // the repositories' own
    expect(screen.getByText('No story yet.')).toBeInTheDocument();
  });

  it('folds in the criteria of a story picked beside another', async () => {
    render(<Editing />);
    await userEvent.click(screen.getByRole('button', { name: 'Add a story' }));
    await userEvent.click(screen.getByRole('button', { name: /US-4 Share a trail/ }));
    expect(document.querySelector('[data-story-id="s4"]')?.parentElement).toHaveClass('ta-fade--in');
    expect(screen.getByText('Copies a link').closest('[data-folding]')).not.toBeNull();
    expect(screen.getByText('Finds a trail').closest('[data-folding]')).toBeNull();
  });

  it('closes the whole box with the last story no scenario covered, and puts the cursor in the new card', async () => {
    render(<Editing />);
    const box = screen.getByRole('group', { name: /no scenario covers/ });
    const focused = vi.spyOn(HTMLElement.prototype, 'focus');
    await userEvent.click(screen.getByRole('button', { name: 'Add a scenario for it: US-4' }));
    expect(focused).toHaveBeenLastCalledWith({ preventScroll: true });
    focused.mockRestore();
    expect(inert(box)).not.toBeNull();
    expect(box).toHaveTextContent('US-4');
    expect(screen.getByRole('textbox', { name: 'Title of scenario 2' })).toHaveFocus();
    await motion.finish();
    expect(box).not.toBeInTheDocument();
  });
});

describe('the revisions sheet', () => {
  const sheet = (head: number, open = true) => (
    <MemoryRouter>
      <RevisionsDrawer open={open} onClose={vi.fn()} documentId="d1" kind="sprint_report" compare={null} head={head} storyName={(id) => id} />
    </MemoryRouter>
  );
  const entries = (...numbers: number[]) => ({ revisions: numbers.map((number) => makeRevisionEntry({ number })) });

  it('brings the revisions in once, and keeps them while they are read again after a save', async () => {
    vi.mocked(api.getDocument).mockImplementation(async () => makeDocument('sprint_report'));
    vi.mocked(api.getDocumentRevisions).mockResolvedValueOnce(entries(2, 1));
    const { rerender } = render(sheet(2, false));
    rerender(sheet(2));
    await screen.findByText('Revision 2', { selector: '.document-revisions__number' });
    expect(arrivals()).toHaveLength(2);
    motion.played.length = 0;

    rerender(sheet(3, false));
    await motion.finish();
    const again = deferred<ReturnType<typeof entries>>();
    vi.mocked(api.getDocumentRevisions).mockReturnValueOnce(again.promise);
    rerender(sheet(3));
    // The rows of before, any of which can be opened; the default comparison waits for the new list.
    const list = screen.getByRole('list', { name: 'Revisions, newest first' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('heading', { name: /^Changes from/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Changes in revision 2' }));
    expect(screen.getByRole('heading', { name: 'Changes from revision 1 to revision 2' })).toBeInTheDocument();

    await act(async () => again.resolve(entries(3, 2, 1)));
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Revision 3', { selector: '.document-revisions__number' }).closest('[data-folding]')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Changes from revision 1 to revision 2' })).toBeInTheDocument();
    expect(arrivals()).toEqual([]);
  });

  it('shows the skeleton, not the last failure, while it reads again after a save', async () => {
    vi.mocked(api.getDocumentRevisions).mockRejectedValueOnce(new Error('offline'));
    const { rerender } = render(sheet(2));
    expect(await screen.findByText('Couldn’t load the revisions.')).toBeInTheDocument();
    vi.mocked(api.getDocumentRevisions).mockReturnValueOnce(deferred<ReturnType<typeof entries>>().promise);
    rerender(sheet(3));
    expect(screen.queryByText('Couldn’t load the revisions.')).toBeNull();
    expect(document.querySelector('.document-revisions__loading')).not.toBeNull();
  });

  it('names a pair the list on show does not hold yet', async () => {
    vi.mocked(api.getDocument).mockImplementation(async () => makeDocument('sprint_report'));
    vi.mocked(api.getDocumentRevisions).mockResolvedValue(entries(2, 1));
    render(
      <MemoryRouter>
        <RevisionsDrawer open onClose={vi.fn()} documentId="d1" kind="sprint_report" compare={{ older: 2, newer: 3 }} head={3} storyName={(id) => id} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('combobox', { name: 'Newer' })).toHaveValue('3');
  });
});

describe('the document page', () => {
  const ready = (over: Partial<ApiSprintReportBody> = {}): ApiSprintReportBody => ({
    stop: [{ id: 'a', action: 'Skip standups', reason: 'late' }],
    start: [{ id: 'b', action: 'Pair', reason: 'fewer bugs' }],
    keep: [{ id: 'c', action: 'Review', reason: 'it works' }],
    satisfied_note: '',
    ...over,
  });
  const open = async () => {
    render(
      <PreviewProvider>
        <MemoryRouter initialEntries={['/app/projects/p1/documents/d1']}>
          <Routes>
            <Route path="/app/projects/:projectId/documents/:documentId" element={<DocumentPage />} />
            <Route path="*" element={<p>Elsewhere</p>} />
          </Routes>
        </MemoryRouter>
      </PreviewProvider>,
    );
    await screen.findByRole('heading', { level: 1 });
  };
  beforeEach(() => {
    vi.mocked(api.getDocument).mockResolvedValue(makeDocument('sprint_report', { body: ready() }));
    vi.mocked(api.getDocumentStories).mockResolvedValue({ stories: [] });
  });

  it('crossfades the save state with only the new one for a screen reader, and fades what holds Finalize', async () => {
    await open();
    await userEvent.type(screen.getByRole('textbox', { name: 'Action 1, Start doing' }), '!');
    expect(screen.getByText('All changes saved')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Unsaved changes')).not.toHaveAttribute('aria-hidden');
    await motion.finish();
    expect(screen.queryByText('All changes saved')).toBeNull();

    const hold = screen.getByText('Save first');
    await userEvent.type(screen.getByRole('textbox', { name: 'Action 1, Start doing' }), '{Backspace}');
    expect(inert(hold)).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Finalize' })).toBeEnabled();
    await motion.finish();
    expect(hold).not.toBeInTheDocument();
  });

  it('folds the refusal out, with its last words, once the edit answers it', async () => {
    await open();
    await userEvent.clear(screen.getByRole('textbox', { name: 'Action 1, Start doing' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const alert = screen.getByRole('alert');
    expect(alert.closest('[data-folding]')).not.toBeNull();
    await userEvent.type(screen.getByRole('textbox', { name: 'Action 1, Start doing' }), 'P');
    expect(inert(alert)).not.toBeNull();
    expect(alert).toHaveTextContent('Start doing 1 needs an action');
    await motion.finish();
    expect(alert).not.toBeInTheDocument();
  });

  it('hands in with the dialog leaving in the words it asked with, as the badge turns Final', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Finalize' }));
    const dialog = screen.getByRole('alertdialog');
    vi.mocked(api.finalizeDocument).mockResolvedValue(makeDocument('sprint_report', {
      body: ready(), document: { status: 'final', finalized_revision: 3, finalized_at: '2026-11-17T18:00:00Z' }, derived_frozen: true,
    }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Finalize' }));
    await waitFor(() => expect(inert(dialog)).not.toBeNull());
    expect(dialog).not.toHaveTextContent('Finalize again');
    expect(screen.getByText('Final').closest('[aria-hidden]')).toBeNull();
    expect(screen.getByText('Draft').closest('[aria-hidden]')).not.toBeNull();
    await motion.finish();
    expect(dialog).not.toBeInTheDocument();
    expect(screen.queryByText('Draft')).toBeNull();
  });

  it('shows a document handed in and saved again elsewhere, without a skeleton between', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Finalize' }));
    vi.mocked(api.finalizeDocument).mockRejectedValue(new ApiError(409, DOCUMENT_CHANGED, 'x'));
    vi.mocked(api.getDocument).mockResolvedValue(makeDocument('sprint_report', {
      body: ready({ keep: [] }),
      document: { status: 'final', finalized_revision: 3, finalized_at: '2026-11-17T18:00:00Z', head_revision: 4, edited_since: true },
      revision: { number: 4 },
    }));
    const kept = screen.getByRole('textbox', { name: 'Action 1, Keep doing' });
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Finalize' }));
    expect(await screen.findByText('Final · edited since')).toBeInTheDocument();
    expect(inert(kept)).not.toBeNull();
    await motion.finish();
    expect(kept).not.toBeInTheDocument();
  });

  it('folds out the story a refused save took away', async () => {
    const doc = (missing: boolean) => makeDocument('release_summary', {
      body: { key_story_ids: ['s1', 's2'], known_problems: [], follow_ups: [] },
      derived: releaseSummaryDerived({
        key_stories: [
          { id: 's1', key: 'US-1', title: 'Trail search', acceptance_criteria: ['Finds a trail'], completed: true },
          missing ? { id: 's2', missing: true } : { id: 's2', key: 'US-2', title: 'Offline maps', acceptance_criteria: ['Works'], completed: true },
        ],
      }),
    });
    vi.mocked(api.getDocument).mockResolvedValueOnce(doc(false)).mockResolvedValue(doc(true));
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Add a follow-up' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Follow-up 1' }), 'x');
    vi.mocked(api.saveDocument).mockRejectedValue(new ApiError(422, STORY_NOT_IN_PROJECT, 'x'));
    const gone = screen.getByRole('button', { name: 'Remove US-2' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(inert(gone)).not.toBeNull());
    expect(screen.getByRole('textbox', { name: 'Follow-up 1' })).toHaveValue('x');
    await motion.finish();
    expect(gone).not.toBeInTheDocument();
  });

  it('goes back to the documents once the delete dialog has left', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete draft' }));
    const dialog = screen.getByRole('alertdialog');
    vi.mocked(api.deleteDocument).mockResolvedValue(undefined);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(inert(dialog)).not.toBeNull());
    expect(screen.queryByText('Elsewhere')).toBeNull();
    await motion.finish();
    expect(await screen.findByText('Elsewhere')).toBeInTheDocument();
  });
});
