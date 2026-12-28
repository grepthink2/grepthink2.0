import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { stubMotion } from '@/test/motion';
import { useHeld, usePresence } from '../usePresence';

function Card({ open }: { open: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted, leaving, opened } = usePresence(open, ref);
  return mounted ? <div ref={ref} data-testid="card" data-leaving={leaving} data-opened={opened} /> : null;
}
const card = () => screen.queryByTestId('card');

describe('usePresence', () => {
  it('without animations, goes in the commit that closes it', () => {
    const { rerender } = render(<Card open />);
    rerender(<Card open={false} />);
    expect(card()).toBeNull();
  });

  it('says whether it opened after the first render', () => {
    const { rerender } = render(<Card open />);
    expect(card()).toHaveAttribute('data-opened', 'false');
    rerender(<Card open={false} />);
    rerender(<Card open />);
    expect(card()).toHaveAttribute('data-opened', 'true');
  });

  describe('with animations', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => motion.restore());

    it('stays, inert and leaving, until its animation ends', async () => {
      const { rerender } = render(<Card open />);
      expect(card()).not.toHaveAttribute('inert');
      rerender(<Card open={false} />);
      expect(card()).toHaveAttribute('inert');
      expect(card()).toHaveAttribute('data-leaving', 'true');
      await motion.finish();
      expect(card()).toBeNull();
    });

    it('opened again meanwhile, stays: the end of the old animation does not close it', async () => {
      const { rerender } = render(<Card open />);
      const el = card();
      rerender(<Card open={false} />);
      rerender(<Card open />);
      expect(card()).toBe(el);
      expect(card()).not.toHaveAttribute('inert');
      expect(card()).toHaveAttribute('data-leaving', 'false');
      await motion.finish();
      expect(card()).toBe(el);
    });

    it('closed again after that, waits for the second leave, not for the end of the first', async () => {
      const ends: (() => void)[] = [];
      const { rerender } = render(<Card open />);
      card()!.getAnimations = () => [{
        effect: { getComputedTiming: () => ({ endTime: 160 }) },
        finished: new Promise<void>((resolve) => { ends.push(resolve); }),
      } as unknown as Animation];
      rerender(<Card open={false} />);
      rerender(<Card open />);
      rerender(<Card open={false} />);
      ends[0]();
      await motion.finish();
      expect(card()).toHaveAttribute('data-leaving', 'true');
      ends[1]();
      await motion.finish();
      expect(card()).toBeNull();
    });

    it('sets no state once its parent has gone', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { rerender, unmount } = render(<Card open />);
      rerender(<Card open={false} />);
      unmount();
      await motion.finish();
      expect(card()).toBeNull();
      expect(error).not.toHaveBeenCalled();
      error.mockRestore();
    });
  });

  it('with no element to wait for, is over at once', async () => {
    const motion = stubMotion();
    function Bare({ open }: { open: boolean }) {
      const { mounted } = usePresence(open, { current: null });
      return mounted ? <p>Here</p> : null;
    }
    const { rerender } = render(<Bare open />);
    rerender(<Bare open={false} />);
    await motion.finish();
    expect(screen.queryByText('Here')).toBeNull();
    motion.restore();
  });
});

describe('useHeld', () => {
  function Held({ value }: { value: { name: string } | null | undefined }) {
    return <p>{useHeld(value)?.name ?? 'nothing'}</p>;
  }

  it('keeps the last value there was, one built anew in each render too', () => {
    const { rerender } = render(<Held value={null} />);
    expect(screen.getByText('nothing')).toBeInTheDocument();
    rerender(<Held value={{ name: 'a' }} />);
    rerender(<Held value={null} />);
    expect(screen.getByText('a')).toBeInTheDocument();
    rerender(<Held value={{ name: 'b' }} />);
    rerender(<Held value={undefined} />);
    expect(screen.getByText('b')).toBeInTheDocument();
  });
});
