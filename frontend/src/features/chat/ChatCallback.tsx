import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/Button/Button';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Spinner } from '@/components/Spinner/Spinner';
import { chatApi } from '@/lib/api/chat';
import type { ChatProvider } from '@/lib/api/types';
import { PROVIDERS, forgetConnectingTeam, problemOf, recallConnectingTeam } from './chatModel';
import './ChatCallback.scss';

/** What the service put in the address when it sent the browser back. */
interface Returned {
  code: string | null;
  state: string | null;
  error: string | null;
}

/**
 * `/app/<service>/callback`: where a chat service returns the browser after its install screen; the
 * route says which. It hands the `code` and `state` to the API, which names the team it connected, and
 * goes to that team's page. A person who cancelled, a reloaded page or a refusal gets one line and a
 * link back.
 *
 * The address is read once and its query is then taken out of it, so the code and the state do not
 * stay in the address bar or in the history, and a reload sends nothing. The request is made once
 * even when the effect runs twice (StrictMode). A lazy route: nothing of it is in the first download.
 */
export default function ChatCallback({ provider }: { provider: ChatProvider }) {
  const { label } = PROVIDERS[provider];
  const location = useLocation();
  const navigate = useNavigate();
  // Read on the first render only: the address loses its query right after.
  const [returned] = useState<Returned>(() => {
    const query = new URLSearchParams(location.search);
    return { code: query.get('code'), state: query.get('state'), error: query.get('error') };
  });
  const [team] = useState(() => recallConnectingTeam(provider));
  const usable = !returned.error && Boolean(returned.code) && Boolean(returned.state);
  const [problem, setProblem] = useState<string | null>(null);
  const [failed, setFailed] = useState(!usable);
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    if (location.search) navigate(location.pathname, { replace: true });
    if (!usable || !returned.code || !returned.state) return;
    chatApi
      .connectChat(returned.code, returned.state)
      .then((connection) => {
        forgetConnectingTeam(provider);
        navigate(`/app/projects/${connection.project_id}`, { replace: true });
      })
      .catch((err: unknown) => {
        setProblem(problemOf(err, ''));
        setFailed(true);
      });
  }, [location.pathname, location.search, navigate, provider, returned, usable]);

  if (!failed) {
    return (
      <div className="chat-callback" aria-busy="true">
        <Spinner size={24} decorative />
        <p className="chat-callback__text" role="status">Connecting {label}…</p>
      </div>
    );
  }

  return (
    <div className="chat-callback">
      <EmptyState
        titleAs="h2"
        title={`${label} wasn't connected.`}
        description={problem || undefined}
        action={
          team ? (
            <Button variant="outline" to={`/app/projects/${team}`}>
              Back to your team
            </Button>
          ) : (
            <Button variant="outline" to="/app/home">
              Go to Home
            </Button>
          )
        }
      />
    </div>
  );
}
