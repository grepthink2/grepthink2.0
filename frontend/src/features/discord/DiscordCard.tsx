import { DiscordIcon } from '@components/icons/BrandIcons';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Card } from '@/components/Card/Card';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { ToastStack } from '@/components/Toast/Toast';
import { useToasts } from '@/components/Toast/useToasts';
import { Toggle } from '@/components/Toggle/Toggle';
import { ApiError } from '@/lib/api/client';
import { discordApi } from '@/lib/api/discord';
import type { ApiDiscordConnection, DiscordToggle } from '@/lib/api/types';
import { leaveSiteTo } from '@/lib/leaveSite';
import { TOGGLES, problemOf, rememberConnectingTeam } from './discordModel';
import './DiscordCard.scss';

/** The card's heading: Discord's mark, then its name (the mark is decoration; the name is the heading's text). */
const TITLE = (
  <span className="discord-card__title">
    <DiscordIcon size={18} />
    Discord
  </span>
);
const BROKEN = 'Discord stopped accepting posts for this channel. Connect again.';
const CONNECT_FAILED = "Couldn't start connecting. Try again.";
const SAVE_FAILED = "Couldn't save that change. Try again.";
const TEST_FAILED = "Couldn't send the test message. Try again.";
const DISCONNECT_FAILED = "Couldn't disconnect. Try again.";

type Load =
  | { status: 'loading' }
  /** The feature is off (404), or the viewer is not on the team (403): no card. */
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; connection: ApiDiscordConnection };

/** "Connect Discord": remembers the team, asks for Discord's install address and goes there. */
function ConnectButton({ projectId, onFailed }: { projectId: string; onFailed: (message: string | null) => void }) {
  const [opening, setOpening] = useState(false);

  // Going to Discord leaves the button busy while the page unloads. Coming Back can restore this
  // page from the browser's back-forward cache exactly as it was left, busy button and all, and
  // `pageshow` is what says the page is on screen again.
  useEffect(() => {
    const ready = () => setOpening(false);
    window.addEventListener('pageshow', ready);
    return () => window.removeEventListener('pageshow', ready);
  }, []);

  const connect = async () => {
    setOpening(true);
    onFailed(null);
    rememberConnectingTeam(projectId);
    try {
      const { url } = await discordApi.getDiscordAuthorizeUrl(projectId);
      leaveSiteTo(url); // the page unloads: the button stays busy until it does
    } catch (err) {
      setOpening(false);
      onFailed(problemOf(err, CONNECT_FAILED));
    }
  };

  return (
    <Button size="sm" loading={opening} loadingLabel="Opening Discord…" onClick={() => void connect()}>
      Connect Discord
    </Button>
  );
}

/**
 * The team page's Discord card, for a member of the team: connect one channel of the team's Discord
 * server, choose which reminders it gets, send a test message, disconnect. Shown only when the
 * feature is on: it renders nothing until the first answer, and nothing at all for a 404.
 *
 * A lazy chunk (ProjectView loads it for members), with its own client methods, so nothing of it is
 * in the first download.
 */
export default function DiscordCard({ projectId }: { projectId: string }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const { toasts, push, dismiss } = useToasts();

  // Another team starts over. Reset during render, so the load effect never sets state synchronously.
  const [loadedFor, setLoadedFor] = useState(projectId);
  if (loadedFor !== projectId) {
    setLoadedFor(projectId);
    setLoad({ status: 'loading' });
    setConnectError(null);
    setConfirming(false);
  }

  // Only the newest read may commit, so a slow answer for the previous team is dropped.
  const readSeq = useRef(0);
  useEffect(() => {
    const seq = ++readSeq.current;
    discordApi
      .getDiscordConnection(projectId)
      .then((connection) => {
        if (seq === readSeq.current) setLoad({ status: 'ready', connection });
      })
      .catch((err: unknown) => {
        if (seq !== readSeq.current) return;
        const gone = err instanceof ApiError && (err.status === 404 || err.status === 403);
        setLoad({ status: gone ? 'hidden' : 'error' });
      });
  }, [projectId, attempt]);

  if (load.status === 'loading' || load.status === 'hidden') return null;

  if (load.status === 'error') {
    return (
      <Card className="discord-card" title={TITLE}>
        <EmptyState
          variant="error"
          titleAs="p"
          title="Couldn't load Discord."
          onRetry={() => {
            setLoad({ status: 'loading' });
            setAttempt((n) => n + 1);
          }}
        />
      </Card>
    );
  }

  const { connection } = load;
  const setConnection = (next: ApiDiscordConnection) => setLoad({ status: 'ready', connection: next });

  const flip = async (key: DiscordToggle, on: boolean) => {
    // Shown at once. Each save names one toggle, so a failure puts back only its own.
    const withToggle = (value: boolean) => (current: Load): Load =>
      current.status === 'ready'
        ? { status: 'ready', connection: { ...current.connection, toggles: { ...current.connection.toggles, [key]: value } } }
        : current;
    setLoad(withToggle(on));
    try {
      await discordApi.updateDiscordToggles(projectId, { [key]: on });
    } catch (err) {
      setLoad(withToggle(!on));
      push('error', problemOf(err, SAVE_FAILED));
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      await discordApi.sendDiscordTest(projectId);
      push('success', 'Test message sent.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Not connected any more, or Discord says the channel's webhook is gone: read it again.
        setAttempt((n) => n + 1);
      } else {
        push('error', problemOf(err, TEST_FAILED));
      }
    } finally {
      setTesting(false);
    }
  };

  const disconnect = async () => {
    setDisconnectError(null);
    try {
      await discordApi.disconnectDiscord(projectId);
    } catch (err) {
      setDisconnectError(problemOf(err, DISCONNECT_FAILED));
      return;
    }
    setConfirming(false);
    setConnection({ ...connection, connected: false, state: null, channel_url: null, connected_at: null });
  };

  const broken = connection.connected && connection.state === 'broken';
  const active = connection.connected && !broken;
  const disconnectButton = (
    <Button
      variant="danger-ghost"
      size="sm"
      onClick={() => {
        setDisconnectError(null);
        setConfirming(true);
      }}
    >
      Disconnect
    </Button>
  );

  return (
    <Card
      className="discord-card"
      title={TITLE}
      subtitle={active ? 'Connected' : undefined}
      actions={
        connection.connected ? (
          <>
            {active && connection.channel_url && (
              <Button variant="ghost" size="sm" href={connection.channel_url} target="_blank" rel="noreferrer">
                Open channel
              </Button>
            )}
            {disconnectButton}
          </>
        ) : undefined
      }
    >
      {!connection.connected && (
        <div className="discord-card__intro">
          <p className="discord-card__text">
            Get your team&apos;s reminders in a Discord channel. Whoever connects it needs the Manage Server
            permission in that Discord server.
          </p>
          {connectError && <Alert tone="error">{connectError}</Alert>}
          <ConnectButton projectId={projectId} onFailed={setConnectError} />
        </div>
      )}

      {broken && (
        <div className="discord-card__intro">
          <Alert tone="error" actions={<ConnectButton projectId={projectId} onFailed={setConnectError} />}>
            {BROKEN}
          </Alert>
          {connectError && <p className="discord-card__problem">{connectError}</p>}
        </div>
      )}

      {active && (
        <>
          {!connection.sending && <p className="discord-card__quiet">Reminders are not being sent yet.</p>}
          <ul className="discord-card__toggles">
            {TOGGLES.map(({ key, label, when }) => (
              <li key={key}>
                <Toggle
                  label={label}
                  description={when}
                  checked={connection.toggles[key]}
                  onChange={(event) => void flip(key, event.target.checked)}
                />
              </li>
            ))}
          </ul>
          <p className="discord-card__quiet">Posts include the meeting&apos;s Zoom link.</p>
          <Button variant="outline" size="sm" loading={testing} loadingLabel="Sending…" onClick={() => void sendTest()}>
            Send a test message
          </Button>
        </>
      )}

      <ConfirmDialog
        open={confirming}
        destructive
        title="Disconnect Discord?"
        message="GrepThink stops posting reminders to the channel. You can connect again at any time."
        confirmLabel="Disconnect"
        busyLabel="Disconnecting…"
        error={disconnectError}
        onCancel={() => setConfirming(false)}
        onConfirm={disconnect}
      />
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </Card>
  );
}
