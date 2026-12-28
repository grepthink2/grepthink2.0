import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { InlineConfirm } from '@/components/ConfirmDialog/ConfirmDialog';
import { Fold } from '@/components/Fold/Fold';
import { Toggle } from '@/components/Toggle/Toggle';
import { ApiError } from '@/lib/api/client';
import { chatApi } from '@/lib/api/chat';
import type { ApiChatConnection, ChatProvider, ChatToggle } from '@/lib/api/types';
import { leaveSiteTo } from '@/lib/leaveSite';
import { PROVIDERS, TOGGLES, problemOf, rememberConnectingTeam } from './chatModel';

const CONNECT_FAILED = "Couldn't start connecting. Try again.";
const SAVE_FAILED = "Couldn't save that change. Try again.";
const TEST_FAILED = "Couldn't send the test message. Try again.";
const DISCONNECT_FAILED = "Couldn't disconnect. Try again.";

/** "Connect Discord": remembers the team, asks for the service's install address and goes there. */
function ConnectButton({ projectId, provider, onFailed }: {
  projectId: string;
  provider: ChatProvider;
  onFailed: (message: string | null) => void;
}) {
  const [opening, setOpening] = useState(false);
  const { label } = PROVIDERS[provider];

  // Leaving for the service keeps the button busy while the page unloads. Coming Back can restore
  // this page from the browser's back-forward cache exactly as it was left, busy button and all,
  // and `pageshow` is what says the page is on screen again.
  useEffect(() => {
    const ready = () => setOpening(false);
    window.addEventListener('pageshow', ready);
    return () => window.removeEventListener('pageshow', ready);
  }, []);

  const connect = async () => {
    setOpening(true);
    onFailed(null);
    rememberConnectingTeam(provider, projectId);
    try {
      const { url } = await chatApi.getChatAuthorizeUrl(projectId, provider);
      leaveSiteTo(url); // the page unloads: the button stays busy until it does
    } catch (err) {
      setOpening(false);
      onFailed(problemOf(err, CONNECT_FAILED));
    }
  };

  return (
    <Button size="sm" loading={opening} loadingLabel={`Opening ${label}…`} onClick={() => void connect()}>
      Connect {label}
    </Button>
  );
}

export interface ProviderPanelProps {
  projectId: string;
  connection: ApiChatConnection;
  onChange: (change: (connection: ApiChatConnection) => ApiChatConnection) => void;
  /** The service says otherwise than this connection does: read the connections again. */
  onStale: () => void;
  /** A disconnect has started (true) or ended (false): the dialog waits for it. */
  onDisconnecting: (busy: boolean) => void;
  notify: (tone: 'success' | 'error', message: string) => void;
}

/**
 * One chat service in the settings dialog, the same for every service. Not connected: what it does
 * and Connect. Connected: the reminders, a test message, the channel's link and Disconnect. Broken:
 * the alert with Connect, and Disconnect. Disconnecting is asked in a row here, since a dialog never
 * opens over a dialog.
 */
export default function ProviderPanel({
  projectId, connection, onChange, onStale, onDisconnecting, notify,
}: ProviderPanelProps) {
  const { provider } = connection;
  const { label, connectNote } = PROVIDERS[provider];
  const [connectError, setConnectError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const disconnectRef = useRef<HTMLButtonElement>(null);
  /** Set by the question's Cancel: focus goes back to Disconnect once that is shown again. */
  const cancelled = useRef(false);

  const broken = connection.connected && connection.state === 'broken';
  const active = connection.connected && !broken;
  const view = active ? 'active' : broken ? 'broken' : 'none';

  useEffect(() => {
    if (confirming || !cancelled.current) return;
    cancelled.current = false;
    disconnectRef.current?.focus({ preventScroll: true }); // its fold brings it into view once it has its height
  }, [confirming]);

  // The panel changed to another state and took the focused control with it (the test button of a
  // connection that turned out broken, the answer to Disconnect): keep focus inside the dialog.
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    if (!document.activeElement || document.activeElement === document.body) panelRef.current?.focus();
  }, [view]);

  const flip = async (key: ChatToggle, on: boolean) => {
    // Shown at once. Each save names one toggle, so a failure puts back only its own.
    const show = (value: boolean) => onChange((c) => ({ ...c, toggles: { ...c.toggles, [key]: value } }));
    show(on);
    try {
      await chatApi.updateChatToggles(projectId, provider, { [key]: on });
    } catch (err) {
      show(!on);
      notify('error', problemOf(err, SAVE_FAILED));
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      await chatApi.sendChatTest(projectId, provider);
      notify('success', 'Test message sent.');
    } catch (err) {
      // 409: not connected any more, or the channel's webhook is gone. The new read shows which, here.
      if (err instanceof ApiError && err.status === 409) onStale();
      else notify('error', problemOf(err, TEST_FAILED));
    } finally {
      setTesting(false);
    }
  };

  const disconnect = async () => {
    setDisconnectError(null);
    setDisconnecting(true);
    onDisconnecting(true);
    try {
      await chatApi.disconnectChat(projectId, provider);
    } catch (err) {
      setDisconnectError(problemOf(err, DISCONNECT_FAILED));
      return;
    } finally {
      setDisconnecting(false);
      onDisconnecting(false);
    }
    setConfirming(false);
    setConnectError(null);
    onChange((c) => ({ ...c, connected: false, state: null, channel_url: null, connected_at: null }));
  };

  const connect = <ConnectButton projectId={projectId} provider={provider} onFailed={setConnectError} />;

  return (
    <div className="chat-settings__panel" ref={panelRef} tabIndex={-1}>
      {!connection.connected && (
        <>
          <p className="chat-settings__text">
            Get your team&apos;s reminders in a {label} channel. {connectNote}
          </p>
          {connectError && <Alert tone="error">{connectError}</Alert>}
          {connect}
        </>
      )}

      {broken && (
        <>
          <Alert tone="error" actions={connect}>
            {label} stopped accepting posts for this channel. Connect again.
          </Alert>
          {connectError && <p className="chat-settings__text" role="alert">{connectError}</p>}
        </>
      )}

      {active && (
        <>
          {!connection.sending && <p className="chat-settings__quiet">Reminders are not being sent yet.</p>}
          <ul className="chat-settings__toggles">
            {TOGGLES.map(({ key, label: name, when }) => (
              <li key={key}>
                <Toggle
                  label={name}
                  description={when}
                  checked={connection.toggles[key]}
                  onChange={(event) => void flip(key, event.target.checked)}
                />
              </li>
            ))}
          </ul>
          <p className="chat-settings__quiet">Posts include the meeting&apos;s Zoom link.</p>
          <div className="chat-settings__actions">
            <Button variant="outline" size="sm" loading={testing} loadingLabel="Sending…" onClick={() => void sendTest()}>
              Send a test message
            </Button>
            {connection.channel_url && (
              <Button variant="ghost" size="sm" href={connection.channel_url} target="_blank" rel="noreferrer">
                Open channel
              </Button>
            )}
          </div>
        </>
      )}

      {connection.connected && (
        <div className="chat-settings__disconnect">
          <Alert tone="error" className="chat-settings__disconnect-error" open={disconnectError !== null}>{disconnectError}</Alert>
          {/* The question opens in the button's place, and the button comes back in its. */}
          <Fold open={!confirming}>
            <Button variant="danger-ghost" size="sm" ref={disconnectRef} onClick={() => setConfirming(true)}>
              Disconnect
            </Button>
          </Fold>
          <InlineConfirm
            open={confirming}
            message={`Disconnect ${label}? GrepThink stops posting reminders to the channel. You can connect again at any time.`}
            confirmLabel="Disconnect"
            busyLabel="Disconnecting…"
            busy={disconnecting}
            onConfirm={() => void disconnect()}
            onCancel={() => {
              cancelled.current = true;
              setConfirming(false);
              setDisconnectError(null);
            }}
          />
        </div>
      )}
    </div>
  );
}
