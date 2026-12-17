import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cssRules } from '@/test/cssRules';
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
    await vi.advanceTimersByTimeAsync(200); // exit animation
    expect(onDismiss).toHaveBeenCalled();
  });

  it('gives Dismiss a 44px target on phones', () => {
    render(<Toast message="Saved" onDismiss={() => {}} />);
    const [phone] = cssRules('.gt-toast__dismiss', 'max-width: 767px');
    expect(phone.getPropertyValue('min-width')).toBe('44px');
    expect(phone.getPropertyValue('min-height')).toBe('44px');
    expect(phone.getPropertyValue('justify-content')).toBe('center');
    expect(phone.getPropertyValue('align-items')).toBe('center');
  });

  // onDismiss fires after the timeout plus the 150 ms exit animation.
  it('auto-dismisses a success after 5 seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<Toast variant="success" message="Saved" onDismiss={onDismiss} />);
    act(() => { vi.advanceTimersByTime(5149); });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('auto-dismisses an error without an action after 8 seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<Toast variant="error" message="Failed" onDismiss={onDismiss} />);
    act(() => { vi.advanceTimersByTime(8149); });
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
    act(() => { vi.advanceTimersByTime(1150); });
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it('does not call onDismiss once unmounted during its exit', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onDismiss = vi.fn();
    const { unmount } = render(<Toast message="Saved" onDismiss={onDismiss} />);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    unmount();
    await vi.advanceTimersByTimeAsync(200);
    expect(onDismiss).not.toHaveBeenCalled();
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
    for (let s = 0; s < 5; s += 1) {
      act(() => { vi.advanceTimersByTime(1000); });
      rerender(<ToastStack toasts={toasts} onDismiss={onDismiss} />);
    }
    act(() => { vi.advanceTimersByTime(149); });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onDismiss).toHaveBeenCalledWith(7);
  });

  it('renders nothing when empty and caps the stack at three', () => {
    const { container, rerender } = render(<ToastStack toasts={[]} />);
    expect(container.querySelector('.gt-toast-stack')).toBeNull();

    rerender(<ToastStack toasts={[1, 2, 3, 4].map((id) => ({ id, message: `n${id}` }))} />);
    expect(container.querySelectorAll('.gt-toast')).toHaveLength(3);
    expect(screen.queryByText('n4')).not.toBeInTheDocument();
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
