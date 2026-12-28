import { useRef, type ReactNode } from 'react';
import { useHeld, usePresence } from '@/components/hooks/usePresence';

interface FadeLayerProps {
  open: boolean;
  /** It leaves over whatever takes its place, so the height is the new content's at once. @default false */
  over?: boolean;
  children: ReactNode;
}

/**
 * Content that fades in as it opens and out as it closes, inert meanwhile and showing what it last held. Two of them
 * with opposite `open` crossfade in place. There from the start, it does not move.
 */
export function FadeLayer({ open, over = false, children }: FadeLayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted, leaving, opened } = usePresence(open, ref);
  const held = useHeld(open ? children : null);
  if (!mounted) return null;
  const move = leaving ? `gt-tm-fade--out ${over ? 'gt-tm-fade--over' : ''}` : opened ? 'gt-tm-fade--in' : '';
  return <div ref={ref} className={`gt-tm-fade ${move}`.trim()}>{open ? children : held}</div>;
}
