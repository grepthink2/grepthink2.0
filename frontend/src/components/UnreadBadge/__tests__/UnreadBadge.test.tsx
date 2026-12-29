import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { stubMotion } from '@/test/motion';
import { UnreadBadge } from '../UnreadBadge';

describe('UnreadBadge', () => {
  it('renders nothing at zero', () => {
    const { container, rerender } = render(<UnreadBadge count={0} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<UnreadBadge count={-2} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<UnreadBadge count={Number.NaN} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows 99+ over max and reads "120 unread"', () => {
    const { container } = render(<UnreadBadge count={120} />);
    expect(container.firstChild).toHaveClass('gt-unread');
    expect(screen.getByText('99+').closest('.gt-unread__number')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('120 unread')).toHaveClass('gt-visually-hidden');
  });

  it('reads as "n unread" inside a link, or as its own label', () => {
    const { rerender } = render(<a href="/app/messages">Messages <UnreadBadge count={3} /></a>);
    expect(screen.getByRole('link')).toHaveAccessibleName('Messages 3 unread');
    rerender(<a href="/app/messages">Messages <UnreadBadge count={12} max={9} label="12 new messages" /></a>);
    expect(screen.getByRole('link')).toHaveAccessibleName('Messages 12 new messages');
    expect(screen.getByText('9+').closest('.gt-unread__number')).toHaveAttribute('aria-hidden', 'true');
  });

  it('dot shows no number and keeps the label', () => {
    const { container } = render(<UnreadBadge count={5} dot />);
    expect(container.firstChild).toHaveClass('gt-unread', 'gt-unread--dot');
    expect(container.firstChild).toHaveTextContent(/^5 unread$/);
    expect(screen.queryByText('5')).not.toBeInTheDocument();
  });

  it('passes className, native props and ref to its span', () => {
    const ref = createRef<HTMLSpanElement>();
    const { container } = render(<UnreadBadge count={2} className="x" data-key="u" ref={ref} />);
    expect(ref.current).toBe(container.firstChild);
    expect(ref.current).toHaveClass('gt-unread', 'x');
    expect(ref.current).toHaveAttribute('data-key', 'u');
  });
});

describe('UnreadBadge, coming and going', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());
  const badge = () => document.querySelector('.gt-unread');
  const link = (count: number, label?: string) => <a href="/app/messages">Messages <UnreadBadge count={count} label={label} /></a>;

  it('there from the start, does not fade; from none, it does', () => {
    const { unmount } = render(link(3));
    expect(badge()).not.toHaveClass('gt-unread--arriving');
    unmount();
    const { rerender } = render(link(0));
    rerender(link(3));
    expect(badge()).toHaveClass('gt-unread--arriving');
  });

  it('has nothing left to play once it has arrived, however its row is moved, and fades in again from none', () => {
    const { rerender } = render(link(0));
    rerender(link(3));
    fireEvent(badge()!, new Event('webkitAnimationEnd', { bubbles: true })); // the name React listens for where there is no AnimationEvent
    expect(badge()).not.toHaveClass('gt-unread--arriving');
    rerender(link(0));
    expect(badge()).toHaveClass('gt-unread--leaving');
    rerender(link(1));
    expect(badge()).toHaveClass('gt-unread--arriving');
  });

  it('fades out to none holding the last count, which is no longer read', async () => {
    const { rerender } = render(link(3, '3 new'));
    rerender(link(0, '0 new'));
    expect(badge()).toHaveClass('gt-unread--leaving');
    expect(badge()).toHaveTextContent('33 new');
    expect(badge()).toHaveAttribute('inert');
    expect(screen.getByRole('link')).toHaveAccessibleName('Messages');
    await motion.finish();
    expect(badge()).toBeNull();
  });

  it('swaps a changed number, with one text to read at a time', async () => {
    const { rerender } = render(link(3));
    rerender(link(4));
    expect(document.querySelector('.gt-unread__number')).toHaveTextContent('34');
    expect(screen.getByRole('link')).toHaveAccessibleName('Messages 4 unread');
    expect(badge()).not.toHaveClass('gt-unread--arriving');
    await motion.finish();
    expect(document.querySelector('.gt-unread__number')).toHaveTextContent(/^4$/);
  });
});
