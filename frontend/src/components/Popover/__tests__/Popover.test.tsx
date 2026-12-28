import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import { Menu, MenuItem } from '@/components/Menu/Menu';
import { Popover } from '../Popover';

describe('Popover', () => {
  it('renders its surface only while open', () => {
    const { rerender } = render(<Popover anchor={<button>Open</button>}>Body</Popover>);
    expect(screen.queryByText('Body')).toBeNull();
    rerender(<Popover open anchor={<button>Open</button>}>Body</Popover>);
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('closes on Esc without letting the key reach a modal listening behind it', () => {
    const modalEsc = vi.fn();
    document.addEventListener('keydown', modalEsc);   // registered first, like a modal
    const onClose = vi.fn();
    render(<Popover open onClose={onClose} anchor={<button>Open</button>}>Body</Popover>);

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(modalEsc).not.toHaveBeenCalled();
    document.removeEventListener('keydown', modalEsc);
  });

  it('leaves an Esc that ends text composition to the field', () => {
    const outerEsc = vi.fn();
    document.addEventListener('keydown', outerEsc);
    const onClose = vi.fn();
    render(<Popover open onClose={onClose} anchor={<button>Open</button>}><input aria-label="Name" /></Popover>);
    const field = screen.getByRole('textbox', { name: 'Name' });

    fireEvent.keyDown(field, { key: 'Escape', isComposing: true });
    fireEvent.keyDown(field, { key: 'Escape', keyCode: 229 });
    expect(onClose).not.toHaveBeenCalled();
    // The key goes on to the field's own listeners, unstopped.
    expect(outerEsc).toHaveBeenCalledTimes(2);
    document.removeEventListener('keydown', outerEsc);
  });

  it('closes on a click outside, not on one inside', () => {
    const onClose = vi.fn();
    render(
      <div>
        <p>Elsewhere</p>
        <Popover open onClose={onClose} anchor={<button>Open</button>}><span>Inside</span></Popover>
      </div>,
    );
    fireEvent.mouseDown(screen.getByText('Inside'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByText('Elsewhere'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('with animations', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => motion.restore());

    it('leaves an inert panel until its animation ends, and takes no Esc or press meanwhile', async () => {
      const onClose = vi.fn();
      const behind = vi.fn();
      document.addEventListener('keydown', behind);
      const popover = (open: boolean) => <Popover open={open} onClose={onClose} anchor={<button>Open</button>}>Body</Popover>;
      const { rerender } = render(popover(true));
      rerender(popover(false));
      const panel = screen.getByText('Body');
      expect(panel).toHaveAttribute('inert');
      expect(panel).toHaveClass('gt-popover--leaving');

      fireEvent.keyDown(document.body, { key: 'Escape' });
      fireEvent.mouseDown(document.body);
      expect(onClose).not.toHaveBeenCalled();
      expect(behind).toHaveBeenCalledTimes(1);
      document.removeEventListener('keydown', behind);

      await motion.finish();
      expect(screen.queryByText('Body')).toBeNull();
    });

    it('opened again as it leaves, puts focus in its menu again', () => {
      const popover = (open: boolean) => (
        <Popover open={open} anchor={<button>Open</button>}><Menu ariaLabel="Actions" autoFocus><MenuItem>Rename</MenuItem></Menu></Popover>
      );
      const { rerender } = render(popover(true));
      rerender(popover(false));
      screen.getByRole('button', { name: 'Open' }).focus();
      rerender(popover(true));
      expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
    });

    it('opened again as it leaves, stays and is usable', async () => {
      const { rerender } = render(<Popover open>Body</Popover>);
      rerender(<Popover open={false}>Body</Popover>);
      rerender(<Popover open>Body</Popover>);
      await motion.finish();
      expect(screen.getByText('Body')).not.toHaveAttribute('inert');
      expect(screen.getByText('Body')).not.toHaveClass('gt-popover--leaving');
    });
  });

  it.each([['.gt-popover--bottom', '-1'], ['.gt-popover--top', '1']])('%s settles from its anchor’s side', (selector, y) => {
    expect(cssRules(selector)[0].getPropertyValue('--gt-from-y')).toBe(y);
  });

  it('still fades both ways under reduced motion', () => {
    for (const selector of ['.gt-popover--bottom', '.gt-popover--top', '.gt-popover--leaving']) {
      const [rule] = cssRules(selector, 'prefers-reduced-motion');
      expect(rule.getPropertyPriority('animation-duration')).toBe('important');
    }
  });
});
