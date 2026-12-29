import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cssRules } from '@/test/cssRules';
import { Popover } from '../../Popover/Popover';
import { Tooltip } from '../Tooltip';

describe('Tooltip', () => {
  it('describes its trigger with the bubble text', () => {
    render(<Tooltip content="Reporter: Tony Wu"><span>TW</span></Tooltip>);
    const bubble = screen.getByRole('tooltip');
    expect(bubble).toHaveTextContent('Reporter: Tony Wu');
    expect(screen.getByText('TW').parentElement).toHaveAttribute('aria-describedby', bubble.id);
  });

  it('fades in and out in its own times, under reduced motion too', () => {
    render(<Tooltip content="Due Friday">TSR 4</Tooltip>);
    for (const [selector, time] of [
      ['.gt-tooltip__bubble', 'var(--gt-dur-instant)'],
      ['.gt-tooltip:hover .gt-tooltip__bubble', 'var(--gt-dur-fast)'],
      ['.gt-tooltip.gt-tooltip--dismissed .gt-tooltip__bubble', 'var(--gt-dur-instant)'],
    ]) {
      expect(cssRules(selector)[0].getPropertyValue('transition')).toBe(`opacity ${time} linear`);
      const [reduced] = cssRules(selector, 'prefers-reduced-motion');
      expect(reduced.getPropertyValue('transition-duration')).toBe(time);
      expect(reduced.getPropertyPriority('transition-duration')).toBe('important');
    }
  });

  it('leaves the tab order alone when told the trigger sits inside another control', () => {
    render(<Tooltip content="x" focusable={false}><span>TW</span></Tooltip>);
    expect(screen.getByText('TW').parentElement).not.toHaveAttribute('tabindex');
  });

  it('shows the bubble while anything inside the tooltip has keyboard focus', () => {
    render(<Tooltip content="x"><span>TW</span></Tooltip>);
    const [shown] = cssRules('.gt-tooltip:has(:focus-visible) .gt-tooltip__bubble');
    expect(shown.getPropertyValue('opacity')).toBe('1');
  });

  describe('Esc', () => {
    // A dialog behind the tooltip, closing on an Esc that reaches the document.
    const modalEsc = vi.fn();
    const onDocumentKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') modalEsc();
    };
    beforeEach(() => {
      modalEsc.mockClear();
      document.addEventListener('keydown', onDocumentKey);
    });
    afterEach(() => {
      document.removeEventListener('keydown', onDocumentKey);
    });
    const tooltipOf = (text: string) => screen.getByText(text).closest('.gt-tooltip');

    it('hides a bubble shown by keyboard focus without closing the popover around it', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      render(
        <Popover open onClose={onClose} anchor={<button>Open</button>}>
          <Tooltip content="Due Friday"><span>GT-12</span></Tooltip>
        </Popover>,
      );
      await user.tab();
      await user.tab();
      expect(screen.getByText('GT-12').parentElement).toHaveFocus();

      await user.keyboard('{Escape}');
      expect(tooltipOf('GT-12')).toHaveClass('gt-tooltip--dismissed');
      expect(onClose).not.toHaveBeenCalled();
      expect(modalEsc).not.toHaveBeenCalled();

      // With the bubble gone, the next Esc closes the popover.
      await user.keyboard('{Escape}');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('hides a hovered bubble, which comes back on the next hover', async () => {
      const user = userEvent.setup();
      render(<Tooltip content="Reporter: Tony Wu"><span>TW</span></Tooltip>);
      await user.hover(screen.getByText('TW'));
      await user.keyboard('{Escape}');
      expect(tooltipOf('TW')).toHaveClass('gt-tooltip--dismissed');
      expect(modalEsc).not.toHaveBeenCalled();

      await user.unhover(screen.getByText('TW'));
      expect(tooltipOf('TW')).toHaveClass('gt-tooltip--dismissed');
      await user.hover(screen.getByText('TW'));
      expect(tooltipOf('TW')).not.toHaveClass('gt-tooltip--dismissed');
    });

    it('comes back on the next keyboard focus', async () => {
      const user = userEvent.setup();
      render(<><button>Before</button><Tooltip content="x"><span>TW</span></Tooltip></>);
      await user.tab();
      await user.tab();
      await user.keyboard('{Escape}');
      expect(tooltipOf('TW')).toHaveClass('gt-tooltip--dismissed');
      await user.tab({ shift: true });
      await user.tab();
      expect(tooltipOf('TW')).not.toHaveClass('gt-tooltip--dismissed');
    });

    it('leaves the key alone when no bubble is showing', async () => {
      const user = userEvent.setup();
      render(<><button>Elsewhere</button><Tooltip content="x"><span>TW</span></Tooltip></>);
      await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
      await user.keyboard('{Escape}');
      expect(modalEsc).toHaveBeenCalledTimes(1);

      // A click on the trigger hides its bubble, and the focus it brings shows none.
      const trigger = screen.getByText('TW').parentElement!;
      await user.click(trigger);
      expect(tooltipOf('TW')).toHaveClass('gt-tooltip--dismissed');
      await user.unhover(trigger);
      expect(trigger).toHaveFocus();
      await user.keyboard('{Escape}');
      expect(modalEsc).toHaveBeenCalledTimes(2);
    });

    it('hides the bubble when its control is activated from the keyboard', async () => {
      const user = userEvent.setup();
      render(<Tooltip content="x"><span>TW</span></Tooltip>);
      await user.tab();
      expect(tooltipOf('TW')).not.toHaveClass('gt-tooltip--dismissed');
      await user.keyboard('{Enter}');
      expect(tooltipOf('TW')).toHaveClass('gt-tooltip--dismissed');
      expect(modalEsc).not.toHaveBeenCalled();
    });

    it('keeps the bubble for a touch press: a tap is how a phone shows it', () => {
      render(<Tooltip content="x"><span>TW</span></Tooltip>);
      fireEvent.pointerDown(screen.getByText('TW'), { pointerType: 'touch' });
      expect(tooltipOf('TW')).not.toHaveClass('gt-tooltip--dismissed');
      fireEvent.pointerDown(screen.getByText('TW'), { pointerType: 'mouse' });
      expect(tooltipOf('TW')).toHaveClass('gt-tooltip--dismissed');
    });

    it('hides the bubble a key turned on for a trigger focused without the keyboard', async () => {
      const user = userEvent.setup();
      render(<><button>Elsewhere</button><Tooltip content="x"><span>TW</span></Tooltip></>);
      // Focus that follows a click, as when a dialog places it: no bubble yet.
      await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
      act(() => screen.getByText('TW').parentElement!.focus());

      // The first Esc finds no bubble and is the dialog's; pressing a key on a focused element is
      // what turns :focus-visible on, so the bubble is up from then on.
      await user.keyboard('{Escape}');
      expect(modalEsc).toHaveBeenCalledTimes(1);
      expect(tooltipOf('TW')).not.toHaveClass('gt-tooltip--dismissed');
      await user.keyboard('{Escape}');
      expect(tooltipOf('TW')).toHaveClass('gt-tooltip--dismissed');
      expect(modalEsc).toHaveBeenCalledTimes(1);
    });

    it('does not count a Ctrl, Meta or Alt shortcut as keyboard focus', async () => {
      const user = userEvent.setup();
      render(<><button>Elsewhere</button><Tooltip content="x"><span>TW</span></Tooltip></>);
      await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
      act(() => screen.getByText('TW').parentElement!.focus());

      // Browsers leave :focus-visible off for a shortcut, so no bubble came up and Esc is the dialog's.
      await user.keyboard('{Control>}c{/Control}');
      await user.keyboard('{Escape}');
      expect(modalEsc).toHaveBeenCalledTimes(1);
      expect(tooltipOf('TW')).not.toHaveClass('gt-tooltip--dismissed');
    });

    it('leaves an Esc that ends text composition alone', async () => {
      const user = userEvent.setup();
      render(<Tooltip content="x"><span>TW</span></Tooltip>);
      await user.hover(screen.getByText('TW'));
      fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true });
      expect(modalEsc).toHaveBeenCalledTimes(1);
      expect(tooltipOf('TW')).not.toHaveClass('gt-tooltip--dismissed');
    });
  });
});
