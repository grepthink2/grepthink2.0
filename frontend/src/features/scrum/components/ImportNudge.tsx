import { useEffect, useRef, useState } from 'react';
import { Alert } from '@components/Alert/Alert';
import { Button } from '@components/Button/Button';
import { Fold } from '@components/Fold/Fold';
import { DrawnCheck, SwapLabel } from '@components/SwapLabel/SwapLabel';
import { Textarea } from '@components/Textarea/Textarea';
import { MOVE_IN_BODY, MOVE_IN_PROMPT, MOVE_IN_TITLE } from '@features/connector/prompts';
import { useCopyMoveInPrompt } from '@features/connector/hooks/useCopyMoveInPrompt';
import './ImportNudge.scss';

const storageKey = (projectId: string) => `gt.scrum.importNudgeDismissed.${projectId}`;

/** How long the button reads "Copied". */
const COPIED_MS = 2000;

const COPY = 'Copy the prompt';
const COPIED = <><DrawnCheck size={14} /> Copied</>;

/** This page's own record of a dismissal; it resets on reload. */
const dismissedHere = new Set<string>();

/** Storage that is blocked or full reads as not dismissed, so a dismissal it refused lasts until a reload. */
function readDismissed(projectId: string): boolean {
  if (dismissedHere.has(projectId)) return true;
  try {
    return localStorage.getItem(storageKey(projectId)) !== null;
  } catch {
    return false;
  }
}

function writeDismissed(projectId: string): void {
  dismissedHere.add(projectId);
  try {
    localStorage.setItem(storageKey(projectId), '1');
  } catch {
    // blocked or full: dismissedHere carries it for the rest of this page's life
  }
}

/**
 * Invites a team that already runs sprints elsewhere to bring its board in through the connector
 * (backend `app/mcp`). The page decides when it applies. Dismissed per browser and per project, so
 * the page keys it by project. `onDismissed` runs as it starts to fold away, for the page to place focus: the × that
 * had it is leaving.
 */
export default function ImportNudge({ projectId, onConnect, onDismissed }: {
  projectId: string;
  onConnect: () => void;
  onDismissed?: () => void;
}) {
  const [dismissed, setDismissed] = useState(() => readDismissed(projectId));
  const { copy, copyPrompt } = useCopyMoveInPrompt();

  // "Copied" for one beat, then the button offers the copy again.
  const [saysCopied, setSaysCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copyIt = async () => {
    await copyPrompt();
    setSaysCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaysCopied(false), COPIED_MS);
  };
  const copied = copy === 'copied' && saysCopied;

  return (
    <Fold open={!dismissed} className="import-nudge">
      <div className="import-nudge__box">
        <Alert
          title={MOVE_IN_TITLE}
          onDismiss={() => {
            writeDismissed(projectId);
            setDismissed(true);
            onDismissed?.();
          }}
          actions={(
            <>
              <Button size="sm" variant="outline" onClick={onConnect}>Connect your assistant</Button>
              <Button size="sm" variant="outline" onClick={() => { void copyIt(); }}>
                <SwapLabel name={copied ? 'copied' : 'copy'} widest={[COPY, COPIED]}>{copied ? COPIED : COPY}</SwapLabel>
              </Button>
              <Fold open={copy === 'refused'} className="import-nudge__by-hand">
                <div className="import-nudge__prompt">
                  <Textarea label="Copy this prompt into your assistant" value={MOVE_IN_PROMPT} rows={12} readOnly />
                </div>
              </Fold>
            </>
          )}
        >
          <p>{MOVE_IN_BODY}</p>
        </Alert>
      </div>
    </Fold>
  );
}
