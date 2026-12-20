import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Stepper, type StepperStep } from './Stepper';

const steps: StepperStep[] = [
  { id: 'estimates', label: 'Estimates' },
  { label: 'Repositories', state: 'visited', optional: true },
  { id: 'columns', label: 'Columns' },
  { id: 'people', label: 'People', state: 'error' },
  { label: 'Review' },
];

describe('Stepper', () => {
  it('shows each marker and its state text in a named, ordered navigation list', () => {
    render(<Stepper steps={steps} current={2} ariaLabel="Board setup" className="board-progress" />);

    const nav = screen.getByRole('navigation', { name: 'Board setup' });
    expect(nav).toHaveClass('gt-stepper', 'board-progress');
    const list = within(nav).getByRole('list');
    expect(list.tagName).toBe('OL');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(5);

    const expected = [
      ['done', 'Step 1: Estimates, completed', 'svg.lucide-check'],
      ['visited', 'Step 2: Repositories, visited, not complete (optional)', '2'],
      ['current', 'Step 3: Columns, current step', '3'],
      ['error', 'Step 4: People, has errors', 'svg.lucide-circle-alert'],
      ['upcoming', 'Step 5: Review, not started', '5'],
    ];

    items.forEach((item, index) => {
      const [state, description, marker] = expected[index];
      expect(item).toHaveClass(`gt-stepper__step--${state}`);
      const hiddenText = [...item.querySelectorAll('.gt-visually-hidden')];
      const label = item.querySelector('.gt-stepper__label');
      expect(`${hiddenText[0].textContent}${label?.textContent}${hiddenText[1].textContent}`).toBe(description);
      const markerElement = item.querySelector('.gt-stepper__marker');
      expect(markerElement).toHaveAttribute('aria-hidden', 'true');
      if (marker.startsWith('svg')) {
        expect(markerElement?.querySelector(marker)).toBeInTheDocument();
      } else {
        expect(markerElement).toHaveTextContent(marker);
      }
    });

    expect(items[2]).toHaveAttribute('aria-current', 'step');
    expect(list.querySelectorAll('[aria-current]')).toHaveLength(1);
    expect(within(items[1]).getByText('Optional')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('tabs only to done, visited and error steps and passes their id and index', async () => {
    const user = userEvent.setup();
    const goTo = vi.fn();
    render(<Stepper steps={steps} current={2} onStepClick={goTo} />);

    const [done, visited, error] = screen.getAllByRole('button');
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(done).toHaveAccessibleName(/Step 1: Estimates\s*, completed/);
    expect(visited).toHaveAccessibleName(/Step 2: Repositories\s*, visited, not complete \(optional\)/);
    expect(error).toHaveAccessibleName(/Step 4: People\s*, has errors/);

    await user.tab();
    expect(done).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(visited).toHaveFocus();
    await user.keyboard(' ');
    await user.tab();
    expect(error).toHaveFocus();
    await user.click(error);
    expect(goTo.mock.calls).toEqual([['estimates', 0], [1, 1], ['people', 3]]);
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it('keeps an errored current step current and static', () => {
    render(<Stepper steps={steps} current={3} onStepClick={vi.fn()} />);

    const item = screen.getAllByRole('listitem')[3];
    expect(item).toHaveClass('gt-stepper__step--error');
    expect(item).toHaveAttribute('aria-current', 'step');
    expect(item.querySelector('svg.lucide-circle-alert')).toBeInTheDocument();
    expect(within(item).getByText(', current step, has errors')).toHaveClass('gt-visually-hidden');
    expect(within(item).queryByRole('button')).toBeNull();
  });

  it.each(['done', 'visited', 'upcoming'] as const)('keeps the numbered current marker with a stored %s state', (state) => {
    render(<Stepper steps={[{ label: 'Estimates', state }, { label: 'Columns' }]} onStepClick={vi.fn()} />);

    const item = screen.getAllByRole('listitem')[0];
    expect(item).toHaveClass('gt-stepper__step--current');
    expect(item).toHaveAttribute('aria-current', 'step');
    expect(item.querySelector('.gt-stepper__marker')).toHaveTextContent(/^1$/);
    expect(within(item).getByText(', current step', { exact: true })).toHaveClass('gt-visually-hidden');
    expect(within(item).queryByRole('button')).toBeNull();
  });

  it('uses an explicit state before and after the current step', () => {
    render(<Stepper steps={[
      { label: 'Estimates', state: 'upcoming' },
      { label: 'Columns' },
      { label: 'Repositories', state: 'done' },
    ]} current={1} onStepClick={vi.fn()} />);

    expect(screen.getAllByRole('listitem')[0]).toHaveClass('gt-stepper__step--upcoming');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button')).toHaveAccessibleName(/Repositories\s*, completed/);
  });

  it('shows a compact optional step, the error count and a decorative meter', () => {
    const { rerender } = render(<Stepper steps={steps} current={1} compact onStepClick={vi.fn()} />);
    const nav = screen.getByRole('navigation', { name: 'Progress' });
    expect(nav).toHaveClass('gt-stepper--compact');
    expect(nav).toHaveTextContent('Step 2 of 5 · Repositories (optional) · 1 step has errors');
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(nav.querySelector('.gt-progress__track')).toHaveAttribute('aria-hidden', 'true');
    expect(nav.querySelector('.gt-progress__fill')).toHaveStyle({ width: '40%' });

    const withTwoErrors: StepperStep[] = steps.map((step, index) => index === 1 ? { ...step, state: 'error' } : step);
    rerender(<Stepper steps={withTwoErrors} current={1} compact />);
    expect(nav).toHaveTextContent('Step 2 of 5 · Repositories (optional) · 2 steps have errors');
  });

  it('automatically summarizes seven steps at any width', () => {
    render(<Stepper steps={[...steps, { label: 'Confirm' }, { label: 'Submit' }]} />);

    expect(screen.getByRole('navigation')).toHaveClass('gt-stepper--compact');
    expect(screen.getByRole('navigation')).toHaveTextContent('Step 1 of 7 · Estimates');
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('renders no navigation without a current step', () => {
    render(<Stepper steps={[]} />);
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});
