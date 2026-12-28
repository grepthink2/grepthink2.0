import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Fold } from '@/components/Fold/Fold';

/** A message that could not be sent, where its bubble was: it folds shut, and `onLeft` takes it out of the thread. */
export function FailedRow({ onLeft, children }: { onLeft: () => void; children: ReactNode }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  useLayoutEffect(() => {
    if (!rowRef.current) return;
    // Reading a style makes the open state the one the fold starts from.
    void getComputedStyle(rowRef.current).opacity;
    setOpen(false);
  }, []);
  return (
    <Fold open={open} onLeft={onLeft} className="messages-thread__failed">
      <div ref={rowRef} className="messages-thread__failed-row">{children}</div>
    </Fold>
  );
}
