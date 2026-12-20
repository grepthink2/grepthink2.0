import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cssRules } from '@/test/cssRules';
import { OrderControls } from '../OrderControls';

const upButton = (name = 'US-3') => screen.getByRole('button', { name: `Move ${name} up` });
const downButton = (name = 'US-3') => screen.getByRole('button', { name: `Move ${name} down` });

describe('OrderControls', () => {
  it('names each button for the row it moves and fires onMove on click', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    render(<OrderControls name="US-3" onMove={onMove} data-order-story="s-3" />);

    const up = upButton('US-3');
    const down = downButton('US-3');
    expect(up).toHaveAttribute('data-direction', 'up');
    expect(down).toHaveAttribute('data-direction', 'down');
    expect(up).not.toHaveAttribute('aria-disabled');
    expect(down).not.toHaveAttribute('aria-disabled');
    expect(up.closest('.gt-order')).toHaveAttribute('data-order-story', 's-3');

    await user.click(up);
    await user.click(down);
    expect(onMove.mock.calls).toEqual([['up'], ['down']]);
  });

  it('marks Move up unavailable on the first row while keeping it focusable', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    render(<OrderControls name="In review" first onMove={onMove} />);

    const up = upButton('In review');
    const down = downButton('In review');
    expect(up).toBeEnabled();
    expect(up).toHaveAttribute('aria-disabled', 'true');
    expect(down).not.toHaveAttribute('aria-disabled');

    await user.click(up);
    expect(up).toHaveFocus();
    expect(onMove).not.toHaveBeenCalled();

    await user.click(down);
    expect(onMove).toHaveBeenCalledWith('down');
  });

  it('marks Move down unavailable on the last row while keeping it focusable', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    render(<OrderControls name="In review" last onMove={onMove} />);

    const up = upButton('In review');
    const down = downButton('In review');
    expect(down).toBeEnabled();
    expect(down).toHaveAttribute('aria-disabled', 'true');
    expect(up).not.toHaveAttribute('aria-disabled');

    await user.click(down);
    expect(down).toHaveFocus();
    expect(onMove).not.toHaveBeenCalled();

    await user.click(up);
    expect(onMove).toHaveBeenCalledWith('up');
  });

  it('keeps focus on both buttons and ignores clicks and drags while busy', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    const onDragStart = vi.fn();
    const { container } = render(
      <OrderControls name="US-3" busy onMove={onMove} gripProps={{ onDragStart }} />,
    );

    const up = upButton('US-3');
    const down = downButton('US-3');
    expect(up).toBeEnabled();
    expect(down).toBeEnabled();
    expect(up).toHaveAttribute('aria-disabled', 'true');
    expect(down).toHaveAttribute('aria-disabled', 'true');

    await user.click(up);
    expect(up).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(up).toHaveFocus();

    await user.click(down);
    expect(down).toHaveFocus();
    await user.keyboard(' ');
    expect(down).toHaveFocus();
    expect(onMove).not.toHaveBeenCalled();

    const grip = container.querySelector('.gt-order__grip') as HTMLElement;
    expect(grip).toHaveAttribute('aria-disabled', 'true');
    expect(grip).toHaveAttribute('draggable', 'false');
    const prevented = !fireEvent.dragStart(grip);
    expect(prevented).toBe(true);
    expect(onDragStart).not.toHaveBeenCalled();
  });

  it('omits the grip when no drag handlers are given or when grip is false', () => {
    const { container, rerender } = render(<OrderControls name="US-3" />);
    expect(container.querySelector('.gt-order__grip')).toBeNull();

    rerender(<OrderControls name="US-3" gripProps={{}} />);
    expect(container.querySelector('.gt-order__grip')).toBeNull();

    rerender(<OrderControls name="US-3" grip={false} gripProps={{ onDragStart: vi.fn() }} />);
    expect(container.querySelector('.gt-order__grip')).toBeNull();
  });

  it('renders an aria-hidden, non-focusable grip that receives drag start when handlers are given', async () => {
    const user = userEvent.setup();
    const onDragStart = vi.fn();
    const onDragEnd = vi.fn();
    const { container } = render(
      <OrderControls name="QA" gripProps={{ onDragStart, onDragEnd, className: 'custom-grip' }} />,
    );

    const root = container.querySelector('.gt-order') as HTMLElement;
    const grip = container.querySelector('.gt-order__grip') as HTMLElement;
    expect(grip).not.toBeNull();
    expect(grip).toHaveClass('gt-order__grip', 'custom-grip');
    expect(grip).toHaveAttribute('aria-hidden', 'true');
    expect(grip).toHaveAttribute('draggable', 'true');
    expect(grip).not.toHaveAttribute('tabindex');
    expect(root).not.toHaveAttribute('draggable');

    await user.tab();
    expect(upButton('QA')).toHaveFocus();
    await user.tab();
    expect(downButton('QA')).toHaveFocus();
    await user.tab();
    expect(grip).not.toHaveFocus();

    fireEvent.dragStart(grip);
    fireEvent.dragEnd(grip);
    expect(onDragStart).toHaveBeenCalledTimes(1);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
  });

  it('applies the inline modifier and stylesheet rules for inline and phone layouts', () => {
    const { container, rerender } = render(<OrderControls name="US-3" />);
    expect(container.querySelector('.gt-order')).not.toHaveClass('gt-order--inline');

    rerender(<OrderControls name="US-3" inline className="row-order" />);
    expect(container.querySelector('.gt-order')).toHaveClass('gt-order', 'gt-order--inline', 'row-order');

    expect(cssRules('.gt-order__buttons')[0].getPropertyValue('flex-direction')).toBe('column');
    expect(cssRules('.gt-order--inline .gt-order__buttons')[0].getPropertyValue('flex-direction')).toBe('row');
    expect(cssRules('.gt-order__grip', 'max-width: 767px')[0].getPropertyValue('display')).toBe('none');
    expect(cssRules('.gt-order .gt-order__buttons', 'max-width: 767px')[0].getPropertyValue('flex-direction')).toBe('row');
    expect(cssRules('.gt-order .gt-order__buttons .gt-icon-button', 'max-width: 767px')[0].getPropertyValue('width')).toBe('44px');
    expect(cssRules('.gt-order .gt-order__buttons .gt-icon-button', 'max-width: 767px')[0].getPropertyValue('height')).toBe('44px');
  });

  it('activates Move up and Move down with Enter and Space from the keyboard', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    render(<OrderControls name="US-3" onMove={onMove} />);

    await user.tab();
    expect(upButton('US-3')).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    await user.tab();
    expect(downButton('US-3')).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    expect(onMove.mock.calls).toEqual([['up'], ['up'], ['down'], ['down']]);
  });
});
