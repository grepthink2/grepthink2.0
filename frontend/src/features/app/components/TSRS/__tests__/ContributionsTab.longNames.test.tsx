/** A member's name is often a long email. jsdom lays nothing out, so this reads the styles that keep one inside its panel. */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ContributionsTab from '../ContributionsTab';
import type { TeamMember } from '../tsrsTypes';

const EMAILS = [
  'bartholomew.featherstonehaugh@example.edu',
  'maximiliana.wolfeschlegelsteinhausen@example.edu',
  'christopherson_alexandropoulos@example.edu',
];
const MEMBERS: TeamMember[] = EMAILS.map((name, i) => ({
  id: `u-${i}`,
  name,
  role: 'member',
  isCurrentUser: i === 0,
}));

function renderTab() {
  const { container } = render(
    <ContributionsTab
      members={MEMBERS}
      contributions={{ 'u-0': 34, 'u-1': 33, 'u-2': 33 }}
      onContributionChange={vi.fn()}
      onNext={vi.fn()}
    />,
  );
  return container.querySelector<HTMLElement>('.contributions-tab__legend')!;
}

describe('ContributionsTab with long emails for names', () => {
  it('shortens the name in the legend, never the percentage', () => {
    const legend = renderTab();
    for (const email of EMAILS) {
      const name = within(legend).getByText(email);
      expect(name).toHaveStyle({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
      expect(getComputedStyle(name.parentElement!).minWidth).toMatch(/^0(px)?$/);
    }
    expect(within(legend).getByText('34.0%')).toHaveStyle({ whiteSpace: 'nowrap' });
  });

  it('gives no legend column a width from its content', () => {
    // A bare 1fr track is never narrower than the longest name in it.
    expect(getComputedStyle(renderTab()).gridTemplateColumns).toMatch(/minmax\(min\(100%,/);
  });

  it('breaks the name above a slider, so it can be read whole', () => {
    renderTab();
    for (const email of EMAILS) {
      const label = screen.getAllByText(email).find((el) => el.closest('.contributions-tab__slider'))!;
      expect(getComputedStyle(label.closest('.gt-field__label')!).overflowWrap).toBe('anywhere');
    }
  });
});
