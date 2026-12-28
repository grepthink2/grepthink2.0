import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { Fold } from '@/components/Fold/Fold';
import { ToastStack } from '@/components/Toast/Toast';
import { useToasts } from '@/components/Toast/useToasts';
import { ApiError } from '@/lib/api/client';
import { chatApi } from '@/lib/api/chat';
import type { ApiChatConnection, ChatProvider } from '@/lib/api/types';
import ChatSettingsModal from './ChatSettingsModal';
import { PROVIDERS, firstTab, knownConnections, remindersSummary } from './chatModel';
import './Chat.scss';

const TITLE = 'Chat reminders';
const REFRESH_FAILED = "Couldn't refresh chat reminders. Try again.";

type Load =
  | { status: 'loading' }
  /** No such team (404), or the viewer is not on it (403): no card. */
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; connections: ApiChatConnection[] };

/** One service on the card: its mark, its name, and how it stands. */
function ServiceLine({ connection }: { connection: ApiChatConnection }) {
  const { label, Icon } = PROVIDERS[connection.provider];
  const broken = connection.connected && connection.state === 'broken';
  const active = connection.connected && !broken;
  return (
    <li className="chat-card__service">
      <Icon size={16} />
      <span className="chat-card__name">{label}</span>
      <span className={`chat-card__status ${broken ? 'chat-card__status--broken' : ''}`.trim()}>
        {broken ? 'Needs reconnecting' : active ? remindersSummary(connection.toggles) : 'Not connected'}
      </span>
      {active && !connection.sending && <span className="chat-card__quiet">Reminders are not being sent yet.</span>}
    </li>
  );
}

/**
 * The team page's chat card, for a member of the team: a line per chat service this server has
 * (connected or not, and how many reminders it gets) and one Manage button. Everything a team sets,
 * connecting included, is in the dialog Manage opens, so the card stays a few lines on the page. The
 * `placeholder` holds its place until the first answer, and folds away when no service is set up.
 *
 * A lazy chunk (ProjectView loads it for members), with its own client methods, so nothing of it is
 * in the first download.
 */
export default function ChatCard({ projectId, placeholder }: { projectId: string; placeholder?: ReactNode }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ChatProvider | null>(null);
  const { toasts, push, dismiss } = useToasts();

  // Another team starts over. Reset during render, so the load effect never sets state synchronously.
  const [loadedFor, setLoadedFor] = useState(projectId);
  if (loadedFor !== projectId) {
    setLoadedFor(projectId);
    setLoad({ status: 'loading' });
    setOpen(false);
  }

  // Whether there is something to keep when a later read fails.
  const ready = useRef(false);
  useEffect(() => {
    ready.current = load.status === 'ready';
  }, [load.status]);

  // Only the newest read may commit, so a slow answer for the previous team is dropped.
  const readSeq = useRef(0);
  useEffect(() => {
    const seq = ++readSeq.current;
    chatApi
      .getChatConnections(projectId)
      .then(({ connections }) => {
        if (seq === readSeq.current) setLoad({ status: 'ready', connections: knownConnections(connections) });
      })
      .catch((err: unknown) => {
        if (seq !== readSeq.current) return;
        const gone = err instanceof ApiError && (err.status === 404 || err.status === 403);
        // Read again and not answered: what is on the page stays, the open dialog with it.
        if (!gone && ready.current) push('error', REFRESH_FAILED);
        else setLoad({ status: gone ? 'hidden' : 'error' });
      });
  }, [projectId, attempt, push]);

  /** Changes one service's connection. An answer that comes after the page moved to another team changes nothing. */
  const update = (provider: ChatProvider, change: (connection: ApiChatConnection) => ApiChatConnection) =>
    setLoad((current) =>
      current.status === 'ready'
        ? {
            status: 'ready',
            connections: current.connections.map((c) =>
              c.provider === provider && c.project_id === projectId ? change(c) : c,
            ),
          }
        : current,
    );

  const connections = load.status === 'ready' ? load.connections : [];
  let card: ReactNode = placeholder;
  if (load.status === 'error') {
    card = (
      <Card className="chat-card" title={TITLE}>
        <EmptyState
          variant="error"
          titleAs="p"
          title="Couldn't load chat reminders."
          onRetry={() => {
            setLoad({ status: 'loading' });
            setAttempt((n) => n + 1);
          }}
        />
      </Card>
    );
  } else if (connections.length > 0) {
    card = (
      <Card
        className="chat-card"
        title={TITLE}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setTab(firstTab(connections));
              setOpen(true);
            }}
          >
            Manage
          </Button>
        }
      >
        <ul className="chat-card__services">
          {connections.map((connection) => (
            <ServiceLine key={connection.provider} connection={connection} />
          ))}
        </ul>

        <ChatSettingsModal
          open={open}
          onClose={() => setOpen(false)}
          projectId={projectId}
          connections={connections}
          tab={tab ?? connections[0].provider}
          onTab={setTab}
          onChange={update}
          onStale={() => setAttempt((n) => n + 1)}
          notify={push}
        />
        <ToastStack toasts={toasts} onDismiss={dismiss} />
      </Card>
    );
  }

  // No such team, or no service set up: the place held for the card closes.
  const none = load.status === 'hidden' || (load.status === 'ready' && connections.length === 0);
  return <Fold open={!none}>{card}</Fold>;
}
