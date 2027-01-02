import { useRef } from 'react';
import { Button } from '@components/Button/Button';
import { useHeld, usePresence } from '@components/hooks/usePresence';

interface SaveBarProps {
  /** The document has changes to save, or is saving them. */
  open: boolean;
  saving: boolean;
  /** What refused the last save, the first of them: the page's own list of them is far above. */
  problem: string | null;
  onSave: () => void;
}

/**
 * A phone's second Save, at the foot of the screen while there are unsaved changes: the head's own is a
 * long way up from the last field. The head says the state aloud, so nothing here is a live region. Its
 * place is always there, so the page keeps its height as the bar comes and goes.
 */
export default function SaveBar({ open, saving, problem, onSave }: SaveBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(open, ref);
  const held = useHeld(open ? { saving, problem } : null);
  const shown = open ? { saving, problem } : held;
  return (
    <div className="document-savebar-place">
      {mounted && (
        <div ref={ref} className={leaving ? 'document-savebar document-savebar--leaving' : 'document-savebar'}>
          <span className={shown?.problem ? 'document-savebar__text document-savebar__text--problem' : 'document-savebar__text'}>
            {shown?.problem ?? 'Unsaved changes'}
          </span>
          <Button size="sm" onClick={onSave} loading={shown?.saving} loadingLabel="Saving…">Save</Button>
        </div>
      )}
    </div>
  );
}
