/** The contributions step: how one person's share moves the others', by slider and by number. */
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ContributionsTab from '../ContributionsTab';
import type { ContributionMap, TeamMember } from '../tsrsTypes';

const NAMES = ['Ada', 'Ben', 'Cai', 'Dee'];
const MEMBERS: TeamMember[] = NAMES.map((name) => ({
  id: `id-${name}`,
  name,
  role: 'member',
  isCurrentUser: name === 'Cai',
}));

/** Holds the shares, as the TSR form does. */
function Parent({ start }: { start: number[] }) {
  const [shares, setShares] = useState<ContributionMap>(
    Object.fromEntries(MEMBERS.map((m, i) => [m.id, start[i]])),
  );
  return (
    <ContributionsTab
      members={MEMBERS}
      contributions={shares}
      onContributionChange={setShares}
      onNext={vi.fn()}
    />
  );
}

const box = (name: string) => screen.getByRole('textbox', { name: `${name} contribution percent` });
const slider = (name: string) => screen.getAllByRole('slider')[NAMES.indexOf(name)];

function slide(name: string, value: number) {
  fireEvent.change(slider(name), { target: { value: String(value) } });
}

/** Replaces the number in a person's box, one key at a time. */
async function typeShare(name: string, text: string) {
  const user = userEvent.setup();
  await user.clear(box(name));
  await user.type(box(name), text);
}

/** Everyone's share in team order, after checking that the box and the slider agree. */
function shares(): number[] {
  return NAMES.map((name) => {
    const share = (box(name) as HTMLInputElement).value;
    expect(slider(name)).toHaveValue(share);
    return Number(share);
  });
}

describe('ContributionsTab', () => {
  it('lowers a share with the slider after a higher one was typed', async () => {
    render(<Parent start={[25, 25, 25, 25]} />);
    slide('Ada', 10);
    await typeShare('Ada', '40');
    expect(shares()).toEqual([40, 20, 20, 20]);

    slide('Ada', 30);
    expect(shares()).toEqual([30, 20, 20, 20]);
  });
});
