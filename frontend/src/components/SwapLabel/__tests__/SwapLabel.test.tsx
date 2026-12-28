import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { stubMotion } from '@/test/motion';
import { DrawnCheck, SwapLabel } from '../SwapLabel';

const button = (name: string) => (
  <button type="button"><SwapLabel name={name} widest={['Copy', 'Copied']}>{name}</SwapLabel></button>
);
const layers = () => Array.from(document.querySelectorAll('.gt-swap__layer:not(.gt-swap__layer--reserve)'));

describe('SwapLabel', () => {
  it('without animations, swaps at once', () => {
    const { rerender } = render(button('Copy'));
    rerender(button('Copied'));
    expect(layers().map((el) => el.textContent)).toEqual(['Copied']);
  });

  it('needs no reserved labels, and updates a label that keeps its name', () => {
    const { rerender } = render(<SwapLabel name="count">3 left</SwapLabel>);
    rerender(<SwapLabel name="count">2 left</SwapLabel>);
    expect(document.querySelector('.gt-swap')?.textContent).toBe('2 left');
  });

  it('never reads the reserved labels', () => {
    render(button('Copy'));
    const reserved = Array.from(document.querySelectorAll('.gt-swap__layer--reserve'));
    expect(reserved.map((el) => el.textContent)).toEqual(['Copy', 'Copied']);
    for (const el of reserved) expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button')).toHaveAccessibleName('Copy');
  });

  describe('with animations', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => motion.restore());

    it('has nothing left to play once the new label is in', () => {
      const { rerender } = render(button('Copy'));
      rerender(button('Copied'));
      const added = document.querySelector('.gt-swap__layer--in')!;
      expect(added).toHaveTextContent('Copied');
      fireEvent(added, new Event('webkitAnimationEnd', { bubbles: true })); // the name React listens for where there is no AnimationEvent
      expect(added).not.toHaveClass('gt-swap__layer--in');
      expect(added).toBeInTheDocument();
    });

    it('does not fade the first label', () => {
      render(button('Copy'));
      expect(layers()[0].className).toBe('gt-swap__layer');
    });

    it('leaves the old label, hidden, until it has faded; the name is the new one from the first frame', async () => {
      const { rerender } = render(button('Copy'));
      rerender(button('Copied'));
      expect(screen.getByRole('button')).toHaveAccessibleName('Copied');
      const [old, now] = layers();
      expect(old).toHaveTextContent('Copy');
      expect(old).toHaveClass('gt-swap__layer--out');
      expect(old).toHaveAttribute('aria-hidden', 'true');
      expect(now).toHaveClass('gt-swap__layer--in');
      expect(now).not.toHaveAttribute('aria-hidden');
      await motion.finish();
      expect(layers()).toEqual([now]);
    });

    it('back and forth in a moment, ends with the one label', async () => {
      const { rerender } = render(button('Copy'));
      for (const name of ['Copied', 'Copy', 'Copied']) rerender(button(name));
      expect(screen.getByRole('button')).toHaveAccessibleName('Copied');
      await motion.finish();
      expect(layers().map((el) => el.textContent)).toEqual(['Copied']);
    });
  });
});

describe('DrawnCheck', () => {
  it('draws once as it mounts, hidden from assistive technology', () => {
    const { container } = render(<DrawnCheck className="x" size={20} />);
    expect(container.firstChild).toHaveClass('gt-drawn-check--draws', 'x');
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstChild).toHaveAttribute('width', '20');
  });

  it('plays nothing when still', () => {
    const { container } = render(<DrawnCheck still />);
    expect(container.firstChild).not.toHaveClass('gt-drawn-check--draws');
  });
});
