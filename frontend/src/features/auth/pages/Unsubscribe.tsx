/**
 * The page an unsubscribe link in an email opens, signed out (`/unsubscribe?token=...`). It asks
 * the backend what the link is for, then turns that category of email off when the reader
 * confirms. Opening the link changes nothing, so a mail scanner that follows it cannot
 * unsubscribe anyone. Both requests are public: the token in the URL is the credential.
 *
 * It looks like the emails it is opened from: a plain page, the mark on its green tile beside the
 * name, and the kit's Button and Alert.
 */
import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type ApiUnsubscribeInfo, type ApiUnsubscribeResult } from '@/lib/api';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Fold } from '@/components/Fold/Fold';
import { DrawnCheck, SwapLabel } from '@/components/SwapLabel/SwapLabel';
import './Unsubscribe.scss';

/** The emails' own mark (frontend/public/email/), served from this site. */
const MARK_URL = '/email/mark@2x.png';

const UNSUBSCRIBE_FAILED = 'Could not unsubscribe. Try again later.';

/** What the card shows; `label` is the email category's name, e.g. "Deadline reminders". */
type View =
  | { kind: 'checking' }
  | { kind: 'invalid' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; label: string }
  | { kind: 'done'; label: string };

/**
 * `info` is what the backend said about the token: `undefined` until it answers, `null` when it
 * could not say (a network failure, a rate limit, a server error). That says nothing about the link,
 * so it is "unavailable", not "not valid": the reader can ask again. A link the backend answers for
 * but cannot name a category for is no use either.
 */
function viewOf(
  token: string | null,
  info: ApiUnsubscribeInfo | null | undefined,
  result: ApiUnsubscribeResult | null,
): View {
  if (result) return { kind: 'done', label: result.label };
  if (!token) return { kind: 'invalid' };
  if (info === undefined) return { kind: 'checking' };
  if (info === null) return { kind: 'unavailable' };
  if (info.valid && info.label) return { kind: 'ready', label: info.label };
  return { kind: 'invalid' };
}

function copyFor(view: View): { heading: string; text: string } {
  switch (view.kind) {
    case 'checking':
      return { heading: 'Unsubscribe', text: 'Checking your link…' };
    case 'invalid':
      return { heading: 'Unsubscribe', text: "This unsubscribe link isn't valid. It may be incomplete." };
    case 'unavailable':
      return { heading: 'Unsubscribe', text: "We couldn't check your link right now. Try again in a minute." };
    case 'ready':
      return { heading: `Unsubscribe from ${view.label}?`, text: "You'll stop getting these emails from GrepThink." };
    case 'done':
      return {
        heading: 'Unsubscribed',
        text: `You're unsubscribed from ${view.label}. You can turn these emails back on in Settings.`,
      };
  }
}

/** One link's card. Keyed by its token (see `Unsubscribe`), so a new link starts from scratch. */
const UnsubscribeCard: React.FC<{ token: string | null }> = ({ token }) => {
  const [info, setInfo] = React.useState<ApiUnsubscribeInfo | null | undefined>(undefined);
  const [attempt, setAttempt] = React.useState(0);
  const [result, setResult] = React.useState<ApiUnsubscribeResult | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // The heading stays on the page through every state, so it is where focus goes when the button
  // the reader just used is disabled or replaced: focus on a control that goes away falls to the page.
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void api.getUnsubscribeInfo(token).then((answer) => {
      if (!cancelled) setInfo(answer);
    });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  const checkAgain = () => {
    headingRef.current?.focus();
    setInfo(undefined);
    setAttempt((n) => n + 1);
  };

  const confirm = async () => {
    if (!token) return;
    headingRef.current?.focus();
    setConfirming(true);
    setError(null);
    try {
      setResult(await api.confirmUnsubscribe(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : UNSUBSCRIBE_FAILED);
    } finally {
      setConfirming(false);
    }
  };

  const view = viewOf(token, info, result);
  const { heading, text } = copyFor(view);
  // Only the finished action crossfades: until then the words change at once.
  const done = view.kind === 'done';
  const step = done ? 'done' : 'asking';

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} className="unsubscribe__title">
        <SwapLabel name={step}>
          {done && <DrawnCheck size={20} />}
          {heading}
        </SwapLabel>
      </h1>
      {/* One paragraph whose text follows the page's state, so a screen reader announces each change. */}
      <p className="unsubscribe__text" aria-live="polite">
        <SwapLabel name={step}>{text}</SwapLabel>
      </p>
      {view.kind === 'unavailable' && (
        <div className="unsubscribe__actions">
          <Button variant="outline" size="lg" onClick={checkAgain}>
            Try again
          </Button>
        </div>
      )}
      {(view.kind === 'ready' || done) && (
        <Fold open={!done}>
          <div className="unsubscribe__actions">
            {/* Disabled, not busy, while it is answered: focus is already on the heading (above). */}
            <Button size="lg" onClick={confirm} disabled={confirming}>
              {confirming ? 'Unsubscribing…' : 'Unsubscribe'}
            </Button>
          </div>
        </Fold>
      )}
      <Alert open={error !== null} tone="error" className="unsubscribe__error">
        {error}
      </Alert>
      <Link to="/" className="unsubscribe__link">
        Go to GrepThink
      </Link>
    </>
  );
};

const Unsubscribe: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  return (
    <main className="unsubscribe">
      <div className="unsubscribe__column">
        <p className="unsubscribe__brand">
          <img className="unsubscribe__mark" src={MARK_URL} width={32} height={32} alt="" />
          GrepThink
        </p>
        <UnsubscribeCard key={token ?? ''} token={token} />
      </div>
    </main>
  );
};

export default Unsubscribe;
