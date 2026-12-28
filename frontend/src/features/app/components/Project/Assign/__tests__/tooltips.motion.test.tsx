import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubMotion } from '@/test/motion';
import groupStyles from '../GroupTooltip.scss?raw';
import statStyles from '../StatTooltip.scss?raw';
import GroupTooltip from '../GroupTooltip';
import StatTooltip from '../StatTooltip';
import type { Student } from '../assignTypes';

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  motion = stubMotion();
});
afterEach(() => motion.restore());

const person = (name: string): Student => ({
  id: name, name, email: '', interest: { forFocusedProject: 0, availableMatches: 0 }, takingCS115C: false, preferences: [],
});

describe('The tooltips on Assign', () => {
  it('fade out after the mouse has left', async () => {
    const user = userEvent.setup();
    render(<StatTooltip label="1st Preference">5/5</StatTooltip>);
    await user.hover(screen.getByText('5/5'));
    const bubble = screen.getByRole('tooltip');
    await user.unhover(screen.getByText('5/5'));
    expect(bubble).toBeInTheDocument();
    expect(bubble).toHaveAttribute('inert');
    expect(bubble).toHaveClass('stat-tooltip--leaving');
    expect(bubble).toHaveTextContent('1st Preference');
    await motion.finish();
    expect(bubble).not.toBeInTheDocument();
  });

  it('name a whole group, the student among them', async () => {
    const user = userEvent.setup();
    render(<GroupTooltip members={[person('Ada'), person('Ben')]} selfId="Ben"><b>1</b></GroupTooltip>);
    await user.hover(screen.getByText('1'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Group Ada Ben');
  });

  it('have no motion of their own', () => {
    for (const styles of [statStyles, groupStyles]) expect(styles).not.toMatch(/@keyframes|animation:|prefers-reduced-motion/);
  });
});
