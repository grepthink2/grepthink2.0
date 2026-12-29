/** The form's steps: the icon of a finished one turns into a check. */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import TsrsStepper from '../TsrsStepper';
import type { TsrsTab } from '../tsrsTypes';

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  motion = stubMotion();
});
afterEach(() => motion.restore());

const steps = (activeTab: TsrsTab, done: TsrsTab[]) => (
  <TsrsStepper activeTab={activeTab} completedSteps={new Set(done)} onTabClick={vi.fn()} showScrumMaster={false} />
);
const first = () => screen.getByRole('button', { name: 'Contributions' });

it('crossfades the icon with a check that draws, in one cell and under one name', async () => {
  const { rerender } = render(steps('contributions', []));
  expect(first().querySelector('.gt-drawn-check')).toBeNull();
  rerender(steps('team_feedback', ['contributions']));
  expect(first().querySelectorAll('.gt-swap > .gt-swap__layer')).toHaveLength(2);
  expect(first().querySelector('.gt-drawn-check')).toHaveClass('gt-drawn-check--draws');
  await motion.finish();
  expect(first().querySelectorAll('.gt-swap__layer')).toHaveLength(1);
});

it('has the check of a step that was done before it came back, drawn already', () => {
  render(steps('team_feedback', ['contributions']));
  expect(first().querySelector('.gt-drawn-check')).not.toHaveClass('gt-drawn-check--draws');
});
