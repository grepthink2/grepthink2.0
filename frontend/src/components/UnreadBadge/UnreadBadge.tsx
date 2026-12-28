import { useImperativeHandle, useRef, useState, type HTMLAttributes, type Ref } from 'react';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { useHeld, usePresence } from '@/components/hooks/usePresence';
import '@/components/CountBadge/CountBadge.scss';

export interface UnreadBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  count: number;
  /** The cap, shown as "99+". @default 99 */
  max?: number;
  /** Screen-reader text. @default `${count} unread` */
  label?: string;
  /** An 8px dot with no number (the collapsed sidebar). @default false */
  dot?: boolean;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * The one unread pill (sidebar, header bell, conversation list, message widget), ported from
 * design/components/display/UnreadBadge.jsx: solid error red, a white bold count, "99+" over `max`.
 * It renders nothing at 0. The number on screen is hidden from screen readers, which hear "3 unread"
 * (the real count, past the cap too) or `label`. Inside a control named by `aria-label`, that name
 * hides this text: put the count in the name ("Notifications, 8 unread"). Its styles are the shared
 * count block in components/CountBadge.
 *
 * It fades in from none and out to none, holding the last count, and a changed number swaps.
 *
 * Native props and `ref` reach the span.
 */
export function UnreadBadge({ count, max = 99, label, dot = false, className = '', ref, ...rest }: UnreadBadgeProps) {
  const badgeRef = useRef<HTMLSpanElement>(null);
  const { mounted, leaving, opened } = usePresence(count > 0, badgeRef);
  // Its arrival is over. A class that stayed would play it again each time the badge is moved in the page (a list that
  // changes its order).
  const [arrived, setArrived] = useState(false);
  if (leaving && arrived) setArrived(false);
  const held = useHeld(count > 0 ? { count, label } : null);
  useImperativeHandle(ref, () => badgeRef.current as HTMLSpanElement);
  if (!mounted || !held) return null;
  const shown = held.count > max ? `${max}+` : `${held.count}`;
  return (
    <span
      {...rest}
      ref={badgeRef}
      aria-hidden={leaving || rest['aria-hidden']}
      onAnimationEnd={(e) => {
        rest.onAnimationEnd?.(e);
        if (e.target === e.currentTarget && !leaving) setArrived(true);
      }}
      className={[
        'gt-unread',
        dot ? 'gt-unread--dot' : '',
        leaving ? 'gt-unread--leaving' : opened && !arrived ? 'gt-unread--arriving' : '',
        className,
      ].filter(Boolean).join(' ')}
    >
      {!dot && <span className="gt-unread__number" aria-hidden="true"><SwapLabel name={shown}>{shown}</SwapLabel></span>}
      <span className="gt-visually-hidden">{held.label || `${held.count} unread`}</span>
    </span>
  );
}
