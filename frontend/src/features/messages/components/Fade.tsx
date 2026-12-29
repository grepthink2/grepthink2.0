import { useRef, type HTMLAttributes, type ReactNode } from 'react';
import { useHeld, usePresence } from '@/components/hooks/usePresence';

interface FadeProps extends HTMLAttributes<HTMLSpanElement> {
  open: boolean;
  children: ReactNode;
}

/**
 * A line or a control that fades in as it opens and out as it closes, inert meanwhile and showing what it last held.
 * There from the start, it does not fade. Its styles are in pages/Messages.scss.
 */
export function Fade({ open, className = '', children, ...rest }: FadeProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const { mounted, leaving, opened } = usePresence(open, ref);
  const held = useHeld(open ? children : null);
  if (!mounted) return null;
  const move = leaving ? 'messages-fade--out' : opened ? 'messages-fade--in' : '';
  return <span {...rest} ref={ref} className={[className, move].filter(Boolean).join(' ')}>{open ? children : held}</span>;
}
