import { useRef, type ReactNode } from 'react';
import { useHeld, usePresence } from '@/components/hooks/usePresence';
import './Joining.scss';

/** A control that joins a row of controls and leaves it: it fades, and its neighbours move at once. */
export function Joining({ shown, className = '', children }: { shown: boolean; className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(shown, root);
  const held = useHeld(shown ? children : null);
  if (!mounted) return null;
  return (
    <div ref={root} className={['tsrv-joining', leaving ? 'tsrv-joining--leaving' : '', className].filter(Boolean).join(' ')}>
      {shown ? children : held}
    </div>
  );
}
