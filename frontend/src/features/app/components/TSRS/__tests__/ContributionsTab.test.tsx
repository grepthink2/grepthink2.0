/** The contributions step: how one person's share moves the others', by slider and by number. */
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import ContributionsTab, { forgetDrawnPies } from '../ContributionsTab';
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
const slider = (name: string) => screen.getByRole('slider', { name: name === 'Cai' ? 'Cai (You)' : name });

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

  it('keeps the proportions of the others when one share is typed higher', async () => {
    render(<Parent start={[40, 30, 20, 10]} />);
    await typeShare('Ada', '70');
    expect(shares()).toEqual([70, 15, 10, 5]);
  });

  it('takes from the others only once the typed number needs it, and shows what they are left with', async () => {
    render(<Parent start={[25, 25, 25, 25]} />);
    slide('Ada', 10);
    await typeShare('Ben', '30');
    expect(shares()).toEqual([10, 30, 25, 25]);

    await typeShare('Ben', '52');
    expect(shares()).toEqual([8, 52, 20, 20]);
  });

  it.each([33, 41, 58, 99])('still totals 100 with %i typed', async (typed) => {
    render(<Parent start={[25, 25, 25, 25]} />);
    await typeShare('Ben', String(typed));
    const now = shares();
    expect(now[1]).toBe(typed);
    expect(now.reduce((sum, share) => sum + share, 0)).toBe(100);
  });

  it('does not raise a share with the slider while the team is at 100%', () => {
    render(<Parent start={[40, 30, 20, 10]} />);
    slide('Ben', 60);
    expect(shares()).toEqual([40, 30, 20, 10]);
  });

  it('says what is left to allocate, and takes from the others when the slider asks for more', () => {
    render(<Parent start={[25, 25, 25, 25]} />);
    slide('Ada', 10);
    expect(shares()).toEqual([10, 25, 25, 25]);
    expect(screen.getByText('15% remaining to allocate')).toBeInTheDocument();

    slide('Ada', 70);
    expect(shares()).toEqual([70, 10, 10, 10]);
    expect(screen.queryByText(/remaining to allocate/)).not.toBeInTheDocument();
  });

  it('takes a number over 100 as 100', async () => {
    render(<Parent start={[40, 30, 20, 10]} />);
    await typeShare('Dee', '250');
    await userEvent.tab();
    expect(shares()).toEqual([0, 0, 0, 100]);
  });

  it('ignores letters', async () => {
    render(<Parent start={[40, 30, 20, 10]} />);
    await userEvent.type(box('Ben'), 'x');
    expect(shares()).toEqual([40, 30, 20, 10]);
  });

  it('takes a box emptied and left as 0', async () => {
    render(<Parent start={[40, 30, 20, 10]} />);
    await userEvent.clear(box('Cai'));
    await userEvent.tab();
    expect(shares()).toEqual([40, 30, 0, 10]);
    expect(screen.getByText('20% remaining to allocate')).toBeInTheDocument();
  });
});

describe('ContributionsTab motion', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    forgetDrawnPies();
    motion = stubMotion();
  });
  afterEach(() => motion.restore());
  const drawing = (container: HTMLElement) => container.querySelector('.gt-pie__sweep--drawn') !== null;

  it('draws the pie once, following the slider meanwhile, and is still when the step opens again', async () => {
    const { container, unmount } = render(<Parent start={[25, 25, 25, 25]} />);
    expect(drawing(container)).toBe(true);
    slide('Ada', 0);
    expect(container.querySelectorAll('.gt-pie__slice')).toHaveLength(3);
    await motion.finish();
    slide('Ada', 20);
    expect(container.querySelector('mask')).toBeNull();
    unmount();

    const again = render(<Parent start={[25, 25, 25, 25]} />);
    expect(again.container.querySelector('mask')).toBeNull();
    expect(again.container.querySelectorAll('.gt-pie__slice')).toHaveLength(4);
  });

  it('is a full circle when one member has it all', () => {
    const { container } = render(<Parent start={[100, 0, 0, 0]} />);
    expect(container.querySelector('.gt-pie__slice')!.tagName).toBe('circle');
  });

  it('fades the line about what is left, keeps its room at 100%, and changes its number at once', async () => {
    const { container } = render(<Parent start={[25, 25, 25, 25]} />);
    const layers = () => Array.from(container.querySelectorAll('.contributions-tab__note .gt-swap__layer'));
    // No words, but a line's height.
    expect(layers().map((layer) => layer.textContent)).toEqual(['\u00a0']);
    slide('Ada', 10);
    expect(layers()).toHaveLength(2);
    expect(layers()[1]).toHaveClass('gt-swap__layer--in');
    await motion.finish();
    const [line] = layers();
    slide('Ada', 5);
    expect(layers()).toEqual([line]);
    expect(line).toHaveTextContent('20% remaining to allocate');
  });

  it('puts the error in the same line', () => {
    const { container } = render(
      <ContributionsTab members={MEMBERS} contributions={{ 'id-Ada': 10 }} onContributionChange={vi.fn()} onNext={vi.fn()} error="Must add up to 100%." />,
    );
    expect(container.querySelector('.contributions-tab__note')).toHaveTextContent(/^Must add up to 100%\.$/);
  });
});
