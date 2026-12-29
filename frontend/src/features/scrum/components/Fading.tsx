import { useEffectEvent, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useHeld, usePresence } from '@components/hooks/usePresence';
import './Fading.scss';

interface Props {
  open: boolean;
  /** Fades in on its first render too: it joined others that were already there. @default false */
  appear?: boolean;
  /** Leaves over whatever takes its place, which has its room at once. The parent is its frame. @default false */
  over?: boolean;
  /** Its leave has ended, and it is out of the page. */
  onLeft?: () => void;
  /** @default 'span' */
  as?: 'span' | 'div';
  className?: string;
  children: ReactNode;
}

/**
 * A chip, a button or a form that fades as it comes and goes. While it leaves it is inert and shows what it last held.
 * There from the start, it does not move, unless `appear`. Two with opposite `open`, both `over`, crossfade in place.
 */
export default function Fading({ open, appear = false, over = false, onLeft, as: Tag = 'span', className = '', children }: Props) {
  const ref = useRef<HTMLElement | null>(null);
  const { mounted, leaving, opened } = usePresence(open, ref);
  const held = useHeld(open ? children : null);
  const left = useEffectEvent(() => onLeft?.());
  const wasMounted = useRef(mounted);
  useLayoutEffect(() => {
    if (wasMounted.current && !mounted) left();
    wasMounted.current = mounted;
  }, [mounted]);
  if (!mounted) return null;
  const move = leaving ? `scrum-fade--out${over ? ' scrum-fade--over' : ''}` : opened || appear ? 'scrum-fade--in' : '';
  return (
    <Tag
      ref={(el: HTMLElement | null) => { ref.current = el; }}
      className={['scrum-fade', move, className].filter(Boolean).join(' ')}
    >
      {open ? children : held}
    </Tag>
  );
}
