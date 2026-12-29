import { act, createEvent, fireEvent, screen, within } from '@testing-library/react';
import type { QuestionBlock } from '../../../model/types';
import { draft115b, q } from '../../../model/__tests__/sample';
import { renderEditor } from './host';

const press = (view: ReturnType<typeof renderEditor>, name: string) => view.user.click(screen.getByRole('button', { name }));
const column = (id: string, name: string) =>
  q({ id, kind: 'number', question: name, asked: 'each_member', answered_by: ['review_ta'], min: 0, max: 10, step: 1, unit: '' });

/** jsdom has no DataTransfer, no layout, and gives a drag event no pointer place: each row is 100px tall here. */
function drag(view: ReturnType<typeof renderEditor>, from: string, over: Element, half: 'upper' | 'lower', at: Element = over) {
  vi.useFakeTimers();
  const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn(), effectAllowed: '', dropEffect: '' };
  const grip = view.row(from).querySelector('.gt-order__grip') as Element;
  fireEvent.dragStart(grip, { dataTransfer });
  act(() => vi.runAllTimers());
  vi.useRealTimers();
  const rows = Array.from(view.container.querySelectorAll('[data-drop-before]'));
  rows.forEach((row, i) => {
    row.getBoundingClientRect = () => ({ top: i * 100, height: 100 }) as DOMRect;
  });
  const fire = (kind: 'dragOver' | 'drop') => {
    const event = createEvent[kind](at, { dataTransfer });
    Object.defineProperty(event, 'clientY', { value: rows.indexOf(over) * 100 + (half === 'upper' ? 10 : 90) });
    fireEvent(at, event);
    return event;
  };
  const taken = fire('dragOver').defaultPrevented;
  return { taken, drop: () => fire('drop'), end: () => fireEvent.dragEnd(grip) };
}

describe('moving by keyboard', () => {
  it('takes a block past a heading into the next Section, says where it is and keeps focus', async () => {
    const view = renderEditor(draft115b());
    await press(view, 'Move Testing & CI/CD down');
    expect(view.ids().slice(view.ids().indexOf('s-team'), view.ids().indexOf('s-team') + 2)).toEqual(['s-team', 'b-testing']);
    expect(view.said()).toBe('Testing & CI/CD, 1 of 3 in Team');
    expect(screen.getByRole('button', { name: 'Move Testing & CI/CD down' })).toHaveFocus();
  });

  it('keeps focus on the button of a block that is open', async () => {
    const view = renderEditor(draft115b(), { open: 'b-testing' });
    await press(view, 'Move Testing & CI/CD up');
    expect(screen.getByRole('button', { name: 'Move Testing & CI/CD up' })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Question' })).toBeInTheDocument();
  });

  it('keeps focus on the button as an open block goes into another Section', async () => {
    const view = renderEditor(draft115b());
    await press(view, 'Edit Testing & CI/CD');
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveFocus();
    await press(view, 'Move Testing & CI/CD down');
    expect(view.said()).toBe('Testing & CI/CD, 1 of 3 in Team');
    expect(screen.getByRole('button', { name: 'Move Testing & CI/CD down' })).toHaveFocus();
    await press(view, 'Edit Code review');
    expect(screen.getByRole('textbox', { name: 'Question' })).toHaveFocus();
  });

  it('moves a Section with its blocks; the first cannot go up', async () => {
    const view = renderEditor(draft115b());
    expect(screen.getByRole('button', { name: 'Move Scope up' })).toHaveAttribute('aria-disabled', 'true');
    await press(view, 'Move Demo up');
    expect(view.ids().slice(0, 4)).toEqual(['s-demo', 'b-demo', 's-scope', 'b-project-scope']);
    expect(view.said()).toBe('Demo, section 1 of 9');
    expect(screen.getByRole('button', { name: 'Move Demo up' })).toHaveFocus();
  });

  it('moves a column in its table', async () => {
    const view = renderEditor([column('n-a', 'Hours'), column('n-b', 'Effort')], { open: 'n-b' });
    await press(view, 'Move Effort up');
    expect(view.ids()).toEqual(['n-b', 'n-a']);
    expect(screen.getByRole('table', { name: 'For each team member: Effort, Hours' })).toBeInTheDocument();
  });

  it('unfolds the Section a block moves into', async () => {
    const view = renderEditor(draft115b());
    await press(view, 'Fold Team');
    await press(view, 'Move Testing & CI/CD down');
    expect(screen.getByRole('button', { name: 'Fold Team' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Testing & CI/CD' })).toBeInTheDocument();
  });

  it('goes from one block to the next with the arrow keys', async () => {
    const view = renderEditor(draft115b());
    screen.getByRole('button', { name: 'Edit Code' }).focus();
    await view.user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: 'Edit Code review' })).toHaveFocus();
    await view.user.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('button', { name: 'Edit Demo walkthrough' })).toHaveFocus();
  });
});

describe('moving by hand', () => {
  it('starts from the grip alone, shows where a drop lands, and drops there', () => {
    const view = renderEditor(draft115b());
    const { drop } = drag(view, 'b-demo', view.row('b-testing'), 'upper');
    expect(view.row('b-testing')).toHaveTextContent('Into Code');
    drop();
    expect(view.ids().slice(view.ids().indexOf('b-demo'), view.ids().indexOf('b-demo') + 2)).toEqual(['b-demo', 'b-testing']);
    expect(view.said()).toBe('Demo walkthrough, 3 of 4 in Code');
    expect(view.container.querySelector('.fb-landing')).toBeNull();
    expect(view.row('b-code-review').querySelectorAll('[draggable="true"]')).toHaveLength(1);
  });

  it('drops a Section with its blocks before the next Section', () => {
    const view = renderEditor(draft115b());
    const { drop } = drag(view, 's-demo', view.row('b-testing'), 'upper');
    expect(view.row('s-team')).toHaveTextContent('Demo and its blocks');
    drop();
    const at = view.ids().indexOf('s-demo');
    expect(view.ids().slice(at - 1, at + 3)).toEqual(['b-testing', 's-demo', 'b-demo', 's-team']);
  });

  it('takes a drop beside the rows, in the margin the grips stand in', () => {
    const view = renderEditor(draft115b());
    const margin = view.container.querySelector('.fb-form') as Element;
    const { taken, drop } = drag(view, 's-demo', view.row('s-scope'), 'upper', margin);
    expect(taken).toBe(true);
    expect(view.row('s-scope')).toHaveTextContent('Demo and its blocks');
    drop();
    expect(view.ids().slice(0, 3)).toEqual(['s-demo', 'b-demo', 's-scope']);
  });

  it('drops at the form’s end, and nowhere when it is let go of', () => {
    const view = renderEditor(draft115b());
    const before = view.ids();
    drag(view, 'b-demo', view.row('b-testing'), 'lower').end();
    expect(view.container.querySelector('.fb-landing')).toBeNull();
    expect(view.ids()).toEqual(before);
    drag(view, 'b-demo', view.container.querySelector('.fb-end') as Element, 'lower').drop();
    expect(view.ids().at(-1)).toBe('b-demo');
  });

  it('drops a block on a table before its first column or after its last', () => {
    const blocks = [column('n-a', 'Hours'), column('n-b', 'Effort'), q({ id: 'z' })] as QuestionBlock[];
    const view = renderEditor(blocks);
    const table = within(view.container).getByRole('table').closest('.fb-row--table') as Element;
    drag(view, 'z', table, 'upper').drop();
    expect(view.ids()).toEqual(['z', 'n-a', 'n-b']);
  });
});
