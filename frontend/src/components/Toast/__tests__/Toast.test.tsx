import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import { Toast, ToastStack } from '../Toast';
import { useToasts } from '../useToasts';

describe('Toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the message with a variant class and alerts on errors', () => {
    const { container } = render(<Toast variant="error" message="Couldn’t move GT-12" />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(container.querySelector('.gt-toast--error')).not.toBeNull();
  });

  it('uses a polite status for non-errors, and maps neutral onto info', () => {
    const { container } = render(<Toast variant="neutral" message="Read-only preview" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(container.querySelector('.gt-toast--info')).not.toBeNull();
  });

  it('runs the action and dismisses on demand', async () => {
    // shouldAdvanceTime: Testing Library ends each user-event call on a timer of its own.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(<Toast variant="error" message="Failed" actionLabel="Retry" onAction={onAction} onDismiss={onDismiss} />);

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onAction).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('shows the time it has as a lit bulb, and none when it stays until dismissed', () => {
    const bulb = () => document.querySelector<HTMLElement>('.gt-toast__bulb');
    const time = () => bulb()?.style.getPropertyValue('--gt-toast-time');
    const { rerender } = render(<Toast variant="success" message="Saved" onDismiss={() => {}} />);
    expect(time()).toBe('5000ms');
    expect(bulb()).toHaveAttribute('aria-hidden', 'true');
    rerender(<Toast variant="error" message="Failed" onDismiss={() => {}} />);
    expect(time()).toBe('8000ms');
    rerender(<Toast variant="error" message="Failed" actionLabel="Retry" onDismiss={() => {}} />);
    expect(bulb()).toBeNull();
    rerender(<Toast message="Saved" duration={0} onDismiss={() => {}} />);
    expect(bulb()).toBeNull();
    rerender(<Toast message="Saved" />);
    expect(bulb()).toBeNull();
  });

  it('keeps the bulb’s time under reduced motion', () => {
    render(<Toast message="Saved" onDismiss={() => {}} />);
    const [light] = cssRules('.gt-toast__light', 'prefers-reduced-motion');
    expect(light.getPropertyValue('animation-duration')).toBe('var(--gt-toast-time)');
    expect(light.getPropertyPriority('animation-duration')).toBe('important');
  });

  it('gives Dismiss a 44px target on phones, and the action its height', () => {
    render(<Toast message="Saved" onDismiss={() => {}} />);
    const [phone] = cssRules('.gt-toast__dismiss', 'max-width: 767px');
    expect(phone.getPropertyValue('min-width')).toBe('44px');
    expect(phone.getPropertyValue('min-height')).toBe('44px');
    expect(phone.getPropertyValue('justify-content')).toBe('center');
    expect(phone.getPropertyValue('align-items')).toBe('center');
    expect(cssRules('.gt-toast__action', 'max-width: 767px')[0].getPropertyValue('min-height')).toBe('44px');
  });

  // Without animations a toast goes in the moment its time is up.
  it('auto-dismisses a success after 5 seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<Toast variant="success" message="Saved" onDismiss={onDismiss} />);
    act(() => { vi.advanceTimersByTime(4999); });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('auto-dismisses an error without an action after 8 seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<Toast variant="error" message="Failed" onDismiss={onDismiss} />);
    act(() => { vi.advanceTimersByTime(7999); });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('leaves an actionable error standing', () => {
    vi.useFakeTimers();
    const sticky = vi.fn();
    render(<Toast variant="error" message="Failed" actionLabel="Retry" onDismiss={sticky} />);
    act(() => { vi.advanceTimersByTime(30000); });
    expect(sticky).not.toHaveBeenCalled();
  });

  it('keeps its countdown when the parent re-renders with a new onDismiss, and calls the newest', () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const { rerender } = render(<Toast variant="success" message="Saved" onDismiss={first} />);
    act(() => { vi.advanceTimersByTime(4000); });
    const latest = vi.fn();
    rerender(<Toast variant="success" message="Saved" onDismiss={latest} />);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });

  describe('leaving', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => motion.restore());

    it('is inert until it has gone, and only then calls onDismiss', async () => {
      const onDismiss = vi.fn();
      const { container } = render(<Toast message="Saved" onDismiss={onDismiss} />);
      await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(container.firstChild).toHaveAttribute('inert');
      expect(container.firstChild).toHaveClass('gt-toast--leaving');
      expect(onDismiss).not.toHaveBeenCalled();
      await motion.finish();
      expect(onDismiss).toHaveBeenCalledTimes(1);
      // The parent takes it out. Until then it stays out of sight and out of reach.
      expect(container.firstChild).toHaveAttribute('inert');
      expect(container.firstChild).toHaveClass('gt-toast--leaving');
    });

    it('does not call onDismiss once unmounted during its exit', async () => {
      const onDismiss = vi.fn();
      const { unmount } = render(<Toast message="Saved" onDismiss={onDismiss} />);
      await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      unmount();
      await motion.finish();
      expect(onDismiss).not.toHaveBeenCalled();
    });
  });

  it('draws a check for a success alone', () => {
    const { container, rerender } = render(<Toast variant="success" message="Saved" />);
    expect(container.querySelector('.gt-drawn-check--draws')).not.toBeNull();
    rerender(<Toast variant="error" message="Failed" />);
    expect(container.querySelector('.gt-drawn-check')).toBeNull();
  });
});

describe('ToastStack', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps each toast on its 5 second timer while the screen holding the stack re-renders', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const toasts = [{ id: 7, variant: 'success' as const, message: 'Saved' }];
    const { rerender } = render(<ToastStack toasts={toasts} onDismiss={onDismiss} />);
    // A parent re-render (a drag, a poll) every second hands the stack the same queue.
    for (let s = 0; s < 4; s += 1) {
      act(() => { vi.advanceTimersByTime(1000); });
      rerender(<ToastStack toasts={toasts} onDismiss={onDismiss} />);
    }
    act(() => { vi.advanceTimersByTime(999); });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onDismiss).toHaveBeenCalledWith(7);
  });

  it('renders nothing when empty and caps the stack at three', () => {
    const { rerender } = render(<ToastStack toasts={[]} />);
    expect(document.querySelector('.gt-toast-stack')).toBeNull();

    rerender(<ToastStack toasts={[1, 2, 3, 4].map((id) => ({ id, message: `n${id}` }))} />);
    expect(document.querySelectorAll('.gt-toast')).toHaveLength(3);
    expect(screen.queryByText('n4')).not.toBeInTheDocument();
  });
});

describe('ToastStack, on the page', () => {
  it('is under body, whatever it sits in', () => {
    render(<div style={{ transform: 'translateX(8px)' }}><ToastStack toasts={[{ id: 1, message: 'Saved' }]} /></div>);
    expect(document.querySelector('.gt-toast-stack')?.parentElement).toBe(document.body);
  });

  it('glides the ones above one that has gone, from where they stood', async () => {
    const motion = stubMotion();
    // The stack stands on the bottom edge: a toast's place is the height of what is under it, and an empty one has none.
    const height = (el: Element) => (el.querySelector('.gt-toast') ? 40 : 0) + 8;
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (!this.dataset.reorderId) return { left: 0, top: 700 } as DOMRect;
      const under = Array.from(this.parentElement!.children).slice(Array.from(this.parentElement!.children).indexOf(this));
      const top = 700 - under.reduce((sum, el) => sum + height(el), 0);
      return { left: 0, top, bottom: top + 40 } as DOMRect;
    });
    function Screen() {
      const [toasts, setToasts] = useState([3, 2, 1].map((id) => ({ id, message: `n${id}` })));
      return <ToastStack toasts={toasts} onDismiss={(id) => setToasts(toasts.filter((t) => t.id !== id))} />;
    }
    render(<Screen />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[2]);
    expect(motion.played).toEqual([]);
    await motion.finish();
    expect(screen.queryByText('n1')).toBeNull();
    expect(motion.played.map(({ el, frames }) => [el.textContent, frames[0].translate])).toEqual([['n3', '0px -48px'], ['n2', '0px -48px']]);
    motion.restore();
    vi.restoreAllMocks();
  });
});

describe('useToasts', () => {
  it('queues newest first and dismisses by id', () => {
    const { result } = renderHook(() => useToasts());
    let firstId: string | number = 0;
    act(() => { firstId = result.current.push('info', 'first'); });
    act(() => { result.current.push('error', 'second'); });

    expect(result.current.toasts.map((t) => t.message)).toEqual(['second', 'first']);
    act(() => { result.current.dismiss(firstId); });
    expect(result.current.toasts.map((t) => t.message)).toEqual(['second']);
  });
});
