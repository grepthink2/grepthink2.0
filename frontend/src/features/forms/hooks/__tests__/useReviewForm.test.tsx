import { act, renderHook, waitFor } from '@testing-library/react';
import { api, type ApiReviewForm } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { deferred } from '@/test/deferred';
import { q, TIDEPOOL } from '../../model/__tests__/sample';
import { answer, blocks115b, earlier, reviewForm } from '../../components/review/__tests__/reviewData';
import type { AnswerValue, Block, QuestionBlock, Role } from '../../model/types';
import { useReviewForm } from '../useReviewForm';

vi.mock('@/lib/api', () => ({ api: { getReviewForm: vi.fn(), saveReviewAnswers: vi.fn() } }));
const mocked = vi.mocked(api);
const [rhea, jonah] = TIDEPOOL;

const changed = () => new ApiError(409, 'The form was published again', '', 'FORM_VERSION_CHANGED');
const key = (block_id: string, role: Role = 'review_ta', subject_id: string | null = null) => ({ block_id, role, subject_id });

/** The server takes every answer, and answers with all it holds. */
function takesAnswers(form: ApiReviewForm) {
  let held = form.answers;
  mocked.saveReviewAnswers.mockImplementation(async (_id, { answers }) => {
    const is = (a: (typeof held)[number]) => answers.some((s) => s.block_id === a.block_id && s.role === a.role && s.subject_id === a.subject_id);
    held = [
      ...held.filter((a) => !is(a)),
      ...answers.filter((s) => s.value !== null).map((s) => answer(s.block_id, s.role, s.value, s.subject_id)),
    ];
    return { answers: held };
  });
}

async function load(form: ApiReviewForm) {
  mocked.getReviewForm.mockResolvedValue(form);
  takesAnswers(form);
  const hook = renderHook(({ id }) => useReviewForm(id), { initialProps: { id: 'p-1' } });
  await waitFor(() => expect(hook.result.current.status).not.toBe('loading'));
  const now = () => hook.result.current;
  return {
    ...hook,
    now,
    type: (block_id: string, value: AnswerValue, subject_id: string | null = null) =>
      act(() => now().setValue({ block_id, role: now().as, subject_id }, value)),
    save: () => act(() => now().save()),
    fails: async () => {
      let message = '';
      await act(() => now().save().catch((err: Error) => { message = err.message; }));
      return message;
    },
  };
}
const sent = () => mocked.saveReviewAnswers.mock.calls.map(([, body]) => body);

beforeEach(() => vi.resetAllMocks());

describe('useReviewForm', () => {
  it('reports none when the class has no published form', async () => {
    const { now } = await load(reviewForm({ form: null }));
    expect(now().status).toBe('none');
    expect(now()).toMatchObject({ canAnswer: false, dirty: false, form: null });
  });

  it('says it failed, and loads on a retry', async () => {
    mocked.getReviewForm.mockRejectedValueOnce(new Error('Down'));
    mocked.getReviewForm.mockResolvedValue(reviewForm());
    const { result } = renderHook(() => useReviewForm('p-1'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    act(() => result.current.retry());
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
  });

  it('sends only what changed, trimmed, with null for a cleared answer', async () => {
    const { now, type, save } = await load(reviewForm({
      answers: [answer('b-project-scope', 'review_ta', 'A tide app'), answer('b-demo', 'review_ta', 'Worked'), answer('b-code-review', 'review_ta', 'Tidy')],
    }));
    type('b-project-scope', null);
    type('b-demo', 'Worked ');
    type('b-testing', ' Good ');
    type('b-sponsor-member', 'Contact', rhea.user_id);
    expect(now().dirty).toBe(true);
    await save();
    expect(mocked.saveReviewAnswers).toHaveBeenCalledExactlyOnceWith('p-1', {
      version: 3,
      answers: [
        { ...key('b-project-scope'), value: null },
        { ...key('b-testing'), value: 'Good' },
        { ...key('b-sponsor-member', 'review_ta', rhea.user_id), value: 'Contact' },
      ],
    });
    expect(now().dirty).toBe(false);
  });

  it('is not dirty once a value is back as it was', async () => {
    const { now, type } = await load(reviewForm({ viewer_role: 'instructor', answers: [answer('b-sponsor-satisfaction', 'instructor', 4)] }));
    type('b-sponsor-satisfaction', 5);
    expect(now().dirty).toBe(true);
    type('b-sponsor-satisfaction', 4);
    expect(now().dirty).toBe(false);
  });

  it('keeps what an instructor typed for each role, and sends both sets', async () => {
    const { now, type, save } = await load(reviewForm({ viewer_role: 'instructor' }));
    expect(now().as).toBe('instructor');
    type('b-sponsor-satisfaction', 5);
    act(() => now().setAs('review_ta'));
    type('b-demo', 'Worked');
    expect(now().values).toEqual({ 'b-demo|review_ta|': 'Worked' });
    await save();
    expect(sent()[0].answers).toEqual([{ ...key('b-sponsor-satisfaction', 'instructor'), value: 5 }, { ...key('b-demo'), value: 'Worked' }]);
  });

  it('starts an instructor on the role the form asks, when it asks them nothing', async () => {
    const { now } = await load(reviewForm({ viewer_role: 'instructor' }, [q({ id: 'a', answered_by: ['review_ta'] })]));
    expect(now()).toMatchObject({ as: 'review_ta', canAnswer: true });
  });

  it('sends nothing while a Number is off its range, and turns to the role it is marked for', async () => {
    const { now, type, fails } = await load(reviewForm({ viewer_role: 'instructor' }));
    type('b-sponsor-satisfaction', '9');
    act(() => now().setAs('review_ta'));
    type('b-demo', 'Worked');
    expect(now().invalid).toEqual([key('b-sponsor-satisfaction', 'instructor')]);
    expect(await fails()).toBe('Fix the marked answers first');
    expect(mocked.saveReviewAnswers).not.toHaveBeenCalled();
    expect(now()).toMatchObject({ as: 'instructor', dirty: true });
  });

  it('sends more than 200 in as many requests as that takes, and keeps what a later one did not land', async () => {
    const many = Array.from({ length: 51 }, (_, i) => q({ id: `m-${i}`, asked: 'each_member', answered_by: ['review_ta'] }));
    const { now, type, save, fails } = await load(reviewForm({}, many));
    many.forEach((b) => TIDEPOOL.forEach((p) => type(b.id, 'Yes', p.user_id)));
    const takes = mocked.saveReviewAnswers.getMockImplementation()!;
    mocked.saveReviewAnswers.mockImplementationOnce(takes).mockRejectedValueOnce(new Error('Down'));
    expect(await fails()).toBe('Down');
    expect(now().dirty).toBe(true);
    await save();
    expect(sent().map((b) => b.answers.length)).toEqual([200, 4, 4]);
    expect(now().dirty).toBe(false);
  });

  it('a failed save keeps every typed value and stays dirty', async () => {
    const { now, type, fails } = await load(reviewForm());
    type('b-demo', 'Worked');
    mocked.saveReviewAnswers.mockRejectedValueOnce(new Error('Down'));
    expect(await fails()).toBe('Down');
    expect(now()).toMatchObject({ dirty: true, stale: null, values: { 'b-demo|review_ta|': 'Worked' } });
  });

  it('sends an answer put back as it was, when the save before it was never answered', async () => {
    const { now, type, fails, save } = await load(reviewForm({ answers: [answer('b-demo', 'review_ta', 'Mine')] }));
    type('b-demo', 'Other');
    mocked.saveReviewAnswers.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await fails();
    type('b-demo', 'Mine');
    expect(now().dirty).toBe(true);
    await save();
    expect(sent()[1].answers).toEqual([{ ...key('b-demo'), value: 'Mine' }]);
    expect(now().dirty).toBe(false);
  });

  it('keeps what is typed while a save is on its way', async () => {
    const { now, type } = await load(reviewForm());
    type('b-demo', 'Worked');
    const reply = deferred<{ answers: ReturnType<typeof answer>[] }>();
    mocked.saveReviewAnswers.mockReturnValueOnce(reply.promise);
    let saving = Promise.resolve();
    act(() => { saving = now().save(); });
    type('b-demo', 'Worked well');
    await act(async () => {
      reply.resolve({ answers: [answer('b-demo', 'review_ta', 'Worked')] });
      await saving;
    });
    expect(now()).toMatchObject({ dirty: true, values: { 'b-demo|review_ta|': 'Worked well' } });
  });

  it('takes a colleague’s newer answer where nothing was changed, and never sends the older one', async () => {
    const { now, type, save } = await load(reviewForm({ answers: [answer('b-demo', 'review_ta', 'Mine')] }));
    type('b-demo', 'Other');
    type('b-demo', 'Mine');
    type('b-testing', 'Good');
    mocked.saveReviewAnswers.mockResolvedValueOnce({ answers: [answer('b-demo', 'review_ta', 'Theirs'), answer('b-testing', 'review_ta', 'Good')] });
    await save();
    expect(now()).toMatchObject({ dirty: false, values: { 'b-demo|review_ta|': 'Theirs' } });
  });

  it('an answer given again is no longer an earlier one', async () => {
    const was = q({ id: 'b-demo', kind: 'short_answer', answered_by: ['review_ta'] });
    const { now, type, save } = await load(reviewForm({ earlier: [earlier(was, { value: 'Fine' })] }));
    type('b-demo', 'Worked');
    await save();
    expect(now().earlier).toEqual([]);
  });

  it('forgets what was typed about another team', async () => {
    const { now, type, rerender } = await load(reviewForm());
    type('b-demo', 'Worked');
    rerender({ id: 'p-2' });
    expect(now().status).toBe('loading');
    await waitFor(() => expect(now().status).toBe('ready'));
    expect(now()).toMatchObject({ dirty: false, values: {} });
  });
});

describe('useReviewForm: the form changed while the page was open', () => {
  const edit = (id: string, patch: Partial<QuestionBlock>) => (b: Block) => (b.id === id ? ({ ...b, ...patch }) as Block : b);
  async function republished(blocks: Block[], rest: Partial<ApiReviewForm> = {}) {
    const view = await load(reviewForm());
    const again = async () => {
      mocked.saveReviewAnswers.mockRejectedValueOnce(changed());
      expect(await view.fails()).toBe('The form was published again');
      expect(view.now().stale).toEqual({ needsReload: true, dropped: [] });
      const next = reviewForm(rest, blocks);
      next.form!.version = 4;
      mocked.getReviewForm.mockResolvedValue(next);
      await act(() => view.now().reload());
    };
    return { ...view, again };
  }

  it('a reload keeps what still fits, and gives back the text of what does not', async () => {
    const { now, type, save, again } = await republished(
      blocks115b().filter((b) => b.id !== 'b-testing').map(edit('b-demo', { question: 'The demo' })).map(edit('b-code-review', { asked: 'each_member' })),
    );
    type('b-demo', 'Worked');
    type('b-testing', 'Good');
    type('b-code-review', 'Tidy');
    await again();
    expect(now().values).toEqual({ 'b-demo|review_ta|': 'Worked' });
    expect(now().stale).toEqual({ needsReload: false, dropped: [{ name: 'Testing & CI/CD', words: 'Good' }, { name: 'Code review', words: 'Tidy' }] });
    await save();
    expect(sent()[1]).toEqual({ version: 4, answers: [{ ...key('b-demo'), value: 'Worked' }] });
    act(() => now().dismissDropped());
    expect(now().stale).toBeNull();
  });

  it('says nothing more when all of it fits', async () => {
    const { now, type, again } = await republished(blocks115b());
    type('b-demo', 'Worked');
    await again();
    expect(now()).toMatchObject({ stale: null, dirty: true });
  });

  it('drops what the role no longer answers, and a pick whose option says something else', async () => {
    const { now, type, again } = await republished(blocks115b()
      .map(edit('b-demo', { answered_by: ['instructor'] }))
      .map(edit('b-sponsor-criteria', { options: [{ id: 'o-yes', label: 'Not at all' }, { id: 'o-no', label: 'No' }] })));
    type('b-demo', 'Worked');
    type('b-sponsor-criteria', 'o-yes');
    await again();
    expect(now().dirty).toBe(false);
    expect(now().stale?.dropped).toEqual([
      { name: 'Demo walkthrough', words: 'Worked' },
      { name: 'Did the product meet the sponsor\'s acceptance criteria?', words: 'Yes' },
    ]);
  });

  it('drops a number whose scale is another one now', async () => {
    const number = q({ id: 'n', kind: 'number', question: 'Effort', min: 1, max: 5, step: 1, unit: '', answered_by: ['review_ta'] });
    const { now, type, fails } = await load(reviewForm({}, [number]));
    type('n', 4);
    mocked.saveReviewAnswers.mockRejectedValueOnce(changed());
    await fails();
    mocked.getReviewForm.mockResolvedValue(reviewForm({}, [{ ...number, max: 100 }]));
    await act(() => now().reload());
    expect(now()).toMatchObject({ dirty: false, stale: { dropped: [{ name: 'Effort', words: '4' }] } });
  });

  it('a cleared answer gives way to what a colleague wrote since', async () => {
    const { now, type, fails } = await load(reviewForm({ answers: [answer('b-demo', 'review_ta', 'Mine'), answer('b-testing', 'review_ta', 'Same')] }));
    type('b-demo', null);
    type('b-testing', null);
    mocked.saveReviewAnswers.mockRejectedValueOnce(changed());
    await fails();
    mocked.getReviewForm.mockResolvedValue(reviewForm({ answers: [answer('b-demo', 'review_ta', 'Theirs'), answer('b-testing', 'review_ta', 'Same')] }));
    await act(() => now().reload());
    expect(now().values).toEqual({ 'b-demo|review_ta|': 'Theirs', 'b-testing|review_ta|': null });
  });

  it('is reloading until the form is there, and no longer stale once a save lands', async () => {
    const { now, type, fails, save } = await load(reviewForm());
    type('b-demo', 'Worked');
    mocked.saveReviewAnswers.mockRejectedValueOnce(changed());
    await fails();
    const reply = deferred<ApiReviewForm>();
    mocked.getReviewForm.mockReturnValueOnce(reply.promise);
    let reloading = Promise.resolve();
    act(() => { reloading = now().reload(); });
    expect(now().reloading).toBe(true);
    await act(async () => { reply.reject(new Error('Down')); await reloading.catch(() => {}); });
    expect(now()).toMatchObject({ reloading: false, stale: { needsReload: true } });
    await save();
    expect(now()).toMatchObject({ stale: null, dirty: false });
  });

  it('a member who left does not hold back the other answers', async () => {
    const { now, type, fails } = await load(reviewForm());
    type('b-sponsor-member', 'Contact', jonah.user_id);
    type('b-demo', 'Worked');
    mocked.saveReviewAnswers.mockRejectedValueOnce(new ApiError(400, 'Answer this question for a member of the team', ''));
    mocked.getReviewForm.mockResolvedValue(reviewForm({ people: [{ ...rhea, on_team: true }] }));
    await fails();
    expect(now().stale).toEqual({ needsReload: true, dropped: [] });
    await act(() => now().reload());
    expect(now().values).toEqual({ 'b-demo|review_ta|': 'Worked' });
    expect(now().stale?.dropped).toEqual([{ name: `Role with the sponsor, ${jonah.name}`, words: 'Contact' }]);
  });

  it('a refusal for another reason offers no reload', async () => {
    const { now, type, fails } = await load(reviewForm());
    type('b-demo', 'Worked');
    mocked.saveReviewAnswers.mockRejectedValueOnce(new ApiError(400, 'The answer holds a character that cannot be saved', ''));
    await fails();
    expect(now()).toMatchObject({ stale: null, dirty: true });
  });

  it('a reload that fails keeps what was typed, and the offer', async () => {
    const { now, type, fails } = await load(reviewForm());
    type('b-demo', 'Worked');
    mocked.saveReviewAnswers.mockRejectedValueOnce(changed());
    await fails();
    mocked.getReviewForm.mockRejectedValueOnce(new Error('Down'));
    await act(() => expect(now().reload()).rejects.toThrow('Down'));
    expect(now()).toMatchObject({ dirty: true, stale: { needsReload: true } });
  });
});
