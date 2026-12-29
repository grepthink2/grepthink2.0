import { act, renderHook, waitFor } from '@testing-library/react';
import { api, type ApiForm } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { deferred } from '@/test/deferred';
import { q } from '../../model/__tests__/sample';
import { SAVE_DELAY_MS, useFormDraft } from '../useFormDraft';

vi.mock('@/lib/api', () => ({
  api: { getForm: vi.fn(), saveFormDraft: vi.fn(), publishForm: vi.fn(), discardFormChanges: vi.fn(), patchForm: vi.fn() },
}));
const mocked = vi.mocked(api);

const A = q({ id: 'a', question: 'One?' });
const B = q({ id: 'b', question: 'Two?' });
const C = q({ id: 'c', question: 'Three?' });
const FORM: ApiForm = {
  id: 'f', class_id: 'k', use: 'final_review', assignment_id: null, title: 'Final review form', started_from: 'blank',
  filled_in_by: null, team_page_on: true, status: 'published', version: 1, published_at: '2027-03-08T18:00:00Z', rev: 4,
  saved_at: '2027-03-08T18:00:00Z', blocks: [A, B], published_blocks: [A], answers: { answered: 2, total: 12, unit: 'teams' },
  answers_by_block: { a: 2 },
};
const STALE = new ApiError(409, 'This form was changed somewhere else. Reload it to go on.', '', 'FORM_DRAFT_STALE');
const saved = (rev: number) => ({ rev, saved_at: '2027-03-09T18:00:00Z' });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  Object.values(mocked).forEach((fn) => vi.mocked(fn).mockReset());
  mocked.getForm.mockResolvedValue(FORM);
  let rev = FORM.rev;
  mocked.saveFormDraft.mockImplementation(async () => saved((rev += 1)));
});
afterEach(() => vi.useRealTimers());

async function open(form: ApiForm = FORM) {
  mocked.getForm.mockResolvedValue(form);
  const hook = renderHook(() => useFormDraft('f'));
  await waitFor(() => expect(hook.result.current.form).not.toBeNull());
  return hook;
}
const wait = (ms = SAVE_DELAY_MS) => act(() => vi.advanceTimersByTimeAsync(ms));
const sent = (n: number) => mocked.saveFormDraft.mock.calls[n][1];

it('loads the form and exposes its blocks, published blocks and counts', async () => {
  const hook = renderHook(() => useFormDraft('f'));
  expect(hook.result.current).toMatchObject({ loading: true, form: null });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  expect(hook.result.current).toMatchObject({
    blocks: [A, B], published: [A], answersByBlock: { a: 2 }, title: 'Final review form', saving: 'idle', dirty: false,
  });
  expect(mocked.getForm).toHaveBeenCalledTimes(1);
});

it('says why a form did not load, and loads it again', async () => {
  mocked.getForm.mockRejectedValueOnce(new ApiError(404, 'Form not found', ''));
  const hook = renderHook(() => useFormDraft('f'));
  await waitFor(() => expect(hook.result.current.loadError).toBe('Form not found'));
  act(() => hook.result.current.reload());
  await waitFor(() => expect(hook.result.current.blocks).toEqual([A, B]));
  expect(hook.result.current.loadError).toBeNull();
});

it('saves 800 ms after the last change, with the rev it holds, then holds the new rev', async () => {
  const { result } = await open();
  act(() => result.current.setBlocks([A]));
  await wait(SAVE_DELAY_MS - 50);
  expect(mocked.saveFormDraft).not.toHaveBeenCalled();
  await wait(60);
  expect(mocked.saveFormDraft).toHaveBeenCalledExactlyOnceWith('f', { rev: 4, title: 'Final review form', blocks: [A] });
  expect(result.current.saving).toBe('saved');
  act(() => result.current.setTitle('Review'));
  await wait();
  expect(sent(1)).toEqual({ rev: 5, title: 'Review', blocks: [A] });
});

it('sends one request for several quick changes', async () => {
  const { result } = await open();
  act(() => result.current.setBlocks([A]));
  await wait(300);
  act(() => result.current.setBlocks((blocks) => [...blocks, C]));
  await wait(300);
  act(() => result.current.setTitle('Review'));
  await wait();
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(1);
  expect(sent(0)).toMatchObject({ title: 'Review', blocks: [A, C] });
});

it('does not start a second save while one is in flight; it sends the latest blocks after', async () => {
  const { result } = await open();
  const first = deferred<{ rev: number; saved_at: string }>();
  mocked.saveFormDraft.mockReturnValueOnce(first.promise);
  act(() => result.current.setBlocks([A]));
  await wait();
  act(() => result.current.setBlocks([B]));
  await wait();
  act(() => result.current.setBlocks([C]));
  await wait();
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(1);
  await act(async () => first.resolve(saved(9)));
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(2);
  expect(sent(1)).toMatchObject({ rev: 9, blocks: [C] });
  expect(result.current).toMatchObject({ saving: 'saved', dirty: false });
});

it('goes to failed on an error, keeps the blocks, and retry sends them', async () => {
  const { result } = await open();
  mocked.saveFormDraft.mockRejectedValueOnce(new ApiError(503, 'The database is busy', ''));
  act(() => result.current.setBlocks([C]));
  await wait();
  expect(result.current).toMatchObject({ saving: 'failed', saveError: 'The database is busy', blocks: [C], dirty: true });
  await act(async () => result.current.retry());
  expect(sent(1)).toMatchObject({ rev: 4, blocks: [C] });
  expect(result.current).toMatchObject({ saving: 'saved', saveError: null, dirty: false });
});

it('after a failed save, typing sends the latest blocks once and goes from failed to saved', async () => {
  const { result } = await open();
  mocked.saveFormDraft.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  act(() => result.current.setBlocks([C]));
  await wait();
  expect(result.current.saveError).toMatch(/could not be reached/);
  act(() => result.current.setBlocks([C, A]));
  expect(result.current.saving).toBe('failed');
  await wait();
  await wait(5000);
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(2);
  expect(sent(1).blocks).toEqual([C, A]);
  expect(result.current.saving).toBe('saved');
});

it('goes to stale on 409 FORM_DRAFT_STALE and never saves again', async () => {
  const { result, unmount } = await open();
  mocked.saveFormDraft.mockRejectedValueOnce(STALE);
  act(() => result.current.setBlocks([C]));
  await wait();
  expect(result.current).toMatchObject({ saving: 'stale', dirty: true, blocks: [C] });
  act(() => result.current.setBlocks([C, A]));
  act(() => result.current.retry());
  await wait(5000);
  await act(async () => expect(await result.current.flush()).toBe(false));
  await act(async () => expect(result.current.publish()).rejects.toThrow('changed somewhere else'));
  expect(result.current).toMatchObject({ saving: 'stale', blocks: [C, A] });
  unmount();
  await vi.advanceTimersByTimeAsync(5000);
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(1);
  expect(mocked.publishForm).not.toHaveBeenCalled();
});

it('saves again once a stale draft is loaded again', async () => {
  const { result } = await open();
  mocked.saveFormDraft.mockRejectedValueOnce(STALE);
  act(() => result.current.setBlocks([C]));
  await wait();
  mocked.getForm.mockResolvedValue({ ...FORM, rev: 20, blocks: [B] });
  await act(async () => result.current.reload());
  expect(result.current).toMatchObject({ saving: 'idle', dirty: false, blocks: [B] });
  act(() => result.current.setBlocks([A]));
  await wait();
  expect(sent(1).rev).toBe(20);
});

it('flush saves at once and resolves false when the save fails', async () => {
  const { result } = await open();
  await act(async () => expect(await result.current.flush()).toBe(true));
  expect(mocked.saveFormDraft).not.toHaveBeenCalled();
  act(() => result.current.setBlocks([A]));
  await act(async () => expect(await result.current.flush()).toBe(true));
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(1);
  await wait(2000);
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(1);
  mocked.saveFormDraft.mockRejectedValueOnce(new ApiError(500, 'No', ''));
  act(() => result.current.setBlocks([B]));
  await act(async () => expect(await result.current.flush()).toBe(false));
});

it('publish flushes first, and returns the server’s errors on 422', async () => {
  const { result } = await open();
  const errors = [{ block_id: 'c', field: 'question', message: 'Write the question' }];
  mocked.publishForm.mockRejectedValue(new ApiError(422, errors, ''));
  act(() => result.current.setBlocks([C]));
  await act(async () => expect(await result.current.publish()).toEqual({ ok: false, errors }));
  expect(sent(0).blocks).toEqual([C]);
  expect(mocked.publishForm).toHaveBeenCalledExactlyOnceWith('f', 5);
});

it('does not publish what it could not save', async () => {
  const { result } = await open();
  mocked.saveFormDraft.mockRejectedValueOnce(new ApiError(500, 'The save failed', ''));
  act(() => result.current.setBlocks([C]));
  await act(async () => expect(result.current.publish()).rejects.toThrow('The save failed'));
  expect(mocked.publishForm).not.toHaveBeenCalled();
});

it('publishing waits for a save in flight, and names the rev it left', async () => {
  const { result } = await open();
  const first = deferred<{ rev: number; saved_at: string }>();
  mocked.saveFormDraft.mockReturnValueOnce(first.promise);
  mocked.publishForm.mockResolvedValue({ ...FORM, rev: 10 });
  act(() => result.current.setBlocks([C]));
  await wait();
  let published: Promise<unknown> | undefined;
  act(() => {
    published = result.current.publish();
  });
  expect(mocked.publishForm).not.toHaveBeenCalled();
  await act(async () => {
    first.resolve(saved(9));
    await published;
  });
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(1);
  expect(mocked.publishForm).toHaveBeenCalledExactlyOnceWith('f', 9);
});

it('publish replaces form, published and rev from the response', async () => {
  const { result } = await open();
  mocked.publishForm.mockResolvedValue({ ...FORM, version: 2, rev: 12, blocks: [A, B], published_blocks: [A, B] });
  await act(async () => expect(await result.current.publish()).toEqual({ ok: true }));
  expect(result.current).toMatchObject({ published: [A, B], saving: 'saved', dirty: false });
  expect(result.current.form?.version).toBe(2);
  act(() => result.current.setBlocks([A]));
  await wait();
  expect(sent(0).rev).toBe(12);
});

it('keeps what is typed while a publish runs, and saves it after with the new rev', async () => {
  const { result } = await open();
  const answer = deferred<ApiForm>();
  mocked.publishForm.mockReturnValueOnce(answer.promise);
  let published: Promise<unknown> | undefined;
  await act(async () => {
    published = result.current.publish();
  });
  act(() => result.current.setBlocks([A, B, C]));
  await wait();
  expect(mocked.saveFormDraft).not.toHaveBeenCalled();
  await act(async () => {
    answer.resolve({ ...FORM, rev: 12, published_blocks: [A, B] });
    await published;
  });
  expect(result.current).toMatchObject({ blocks: [A, B, C], dirty: true, published: [A, B] });
  await wait();
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(1);
  expect(sent(0)).toMatchObject({ rev: 12, blocks: [A, B, C] });
});

it('discard replaces the blocks with the published ones', async () => {
  const { result } = await open();
  mocked.discardFormChanges.mockResolvedValue({ ...FORM, rev: 7, blocks: [A] });
  act(() => result.current.setBlocks([C]));
  await act(async () => result.current.discard());
  expect(mocked.discardFormChanges).toHaveBeenCalledExactlyOnceWith('f', 4);
  expect(result.current).toMatchObject({ blocks: [A], dirty: false });
  await wait(2000);
  expect(mocked.saveFormDraft).not.toHaveBeenCalled();
});

it('discard keeps a title that was not saved yet', async () => {
  const { result } = await open();
  mocked.discardFormChanges.mockResolvedValue({ ...FORM, rev: 7, blocks: [A] });
  act(() => result.current.setTitle('Review'));
  await act(async () => result.current.discard());
  await wait();
  expect(sent(0)).toEqual({ rev: 7, title: 'Review', blocks: [A] });
});

it('setTeamPage changes the form at once and puts it back on failure', async () => {
  const { result } = await open();
  const answer = deferred<ApiForm>();
  mocked.patchForm.mockReturnValueOnce(answer.promise);
  let asked: Promise<unknown> | undefined;
  act(() => {
    asked = result.current.setTeamPage(false);
    asked.catch(() => {});
  });
  expect(result.current.form?.team_page_on).toBe(false);
  await act(async () => {
    answer.reject(new ApiError(500, 'No', ''));
    await expect(asked).rejects.toThrow('No');
  });
  expect(result.current.form?.team_page_on).toBe(true);
  expect(mocked.saveFormDraft).not.toHaveBeenCalled();
});

it('is dirty from a change until its save lands', async () => {
  const { result } = await open();
  const first = deferred<{ rev: number; saved_at: string }>();
  mocked.saveFormDraft.mockReturnValueOnce(first.promise);
  act(() => result.current.setBlocks([A]));
  expect(result.current).toMatchObject({ dirty: true, saving: 'saving' });
  await wait();
  expect(result.current.dirty).toBe(true);
  await act(async () => first.resolve(saved(5)));
  expect(result.current).toMatchObject({ dirty: false, saving: 'saved' });
});

it('sends a waiting change as the page goes', async () => {
  const { result, unmount } = await open();
  act(() => result.current.setBlocks([C]));
  unmount();
  expect(mocked.saveFormDraft).toHaveBeenCalledTimes(1);
  expect(sent(0).blocks).toEqual([C]);
});

it('says who fills in an assignment’s form until it is published', async () => {
  const own: ApiForm = { ...FORM, use: 'assignment', assignment_id: 's', filled_in_by: 'each_student', status: 'draft', published_blocks: null };
  const { result } = await open(own);
  act(() => result.current.setFilledInBy('team'));
  await wait();
  expect(sent(0).filled_in_by).toBe('team');
  mocked.publishForm.mockResolvedValue({ ...own, status: 'published', filled_in_by: 'team' });
  await act(async () => void (await result.current.publish()));
  act(() => result.current.setTitle('Check-in'));
  await wait();
  expect(sent(1)).not.toHaveProperty('filled_in_by');
});

describe('a save whose answer is lost', () => {
  /** The server takes the save, and its answer never arrives. The next ones are refused at the old `rev`. */
  function lose(stored: Partial<ApiForm>) {
    mocked.saveFormDraft.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(STALE);
    mocked.getForm.mockResolvedValue({ ...FORM, rev: 5, ...stored });
  }

  it('goes on from it when the server has what was sent, and sends what was typed since', async () => {
    const { result } = await open();
    lose({ blocks: [{ ...C, guidelines_md: '', placeholder: '' }] });
    act(() => result.current.setBlocks([C]));
    await wait();
    act(() => result.current.setBlocks([C, A]));
    await wait();
    expect(sent(2)).toMatchObject({ rev: 5, blocks: [C, A] });
    expect(result.current).toMatchObject({ saving: 'saved', dirty: false, blocks: [C, A] });
  });

  it('is stale all the same when somebody else’s draft is there', async () => {
    const { result } = await open();
    lose({ blocks: [B] });
    act(() => result.current.setBlocks([C]));
    await wait();
    act(() => result.current.setBlocks([C, A]));
    await wait();
    expect(result.current).toMatchObject({ saving: 'stale', blocks: [C, A] });
    expect(mocked.saveFormDraft).toHaveBeenCalledTimes(2);
  });
});

it('saves what waited after a discard that failed', async () => {
  const { result } = await open();
  mocked.discardFormChanges.mockRejectedValue(new ApiError(500, 'The database is busy', ''));
  act(() => result.current.setBlocks([C]));
  await act(async () => expect(result.current.discard()).rejects.toThrow('The database is busy'));
  await wait();
  expect(sent(0)).toMatchObject({ blocks: [C] });
  expect(result.current).toMatchObject({ saving: 'saved', dirty: false });
});

it('keeps a change made while a publish waits for its save', async () => {
  const { result } = await open();
  const save = deferred<{ rev: number; saved_at: string }>();
  mocked.saveFormDraft.mockReturnValueOnce(save.promise);
  mocked.publishForm.mockResolvedValue({ ...FORM, rev: 9, blocks: [A], published_blocks: [A] });
  act(() => result.current.setBlocks([A]));
  let publishing: Promise<unknown> = Promise.resolve();
  act(() => { publishing = result.current.publish(); });
  act(() => result.current.setBlocks([A, C]));
  await act(async () => {
    save.resolve(saved(5));
    await publishing;
  });
  expect(result.current.blocks).toEqual([A, C]);
  await wait();
  expect(mocked.saveFormDraft.mock.lastCall?.[1]).toMatchObject({ blocks: [A, C] });
});
