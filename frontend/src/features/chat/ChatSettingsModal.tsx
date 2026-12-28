import { useId, useState } from 'react';
import { Button } from '@/components/Button/Button';
import { Modal } from '@/components/Modal/Modal';
import { TabPanel, Tabs } from '@/components/Tabs/Tabs';
import type { ApiChatConnection, ChatProvider } from '@/lib/api/types';
import ProviderPanel, { type ProviderPanelProps } from './ProviderPanel';
import { PROVIDERS } from './chatModel';

export interface ChatSettingsModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  /** One per service this server has, never empty. */
  connections: ApiChatConnection[];
  /** The service on show, when there is more than one. */
  tab: ChatProvider;
  onTab: (provider: ChatProvider) => void;
  onChange: (provider: ChatProvider, change: (connection: ApiChatConnection) => ApiChatConnection) => void;
  onStale: () => void;
  notify: ProviderPanelProps['notify'];
}

/**
 * What a team sets for its chat reminders, opened from the card's Manage button: a tab per service,
 * its mark left of its name. With one service there is no strip, and the title carries that mark.
 * A toggle saves as it is flipped, so the footer only closes; the dialog stays open while a
 * disconnect is on its way.
 */
export default function ChatSettingsModal({
  open, onClose, projectId, connections, tab, onTab, onChange, onStale, notify,
}: ChatSettingsModalProps) {
  const idBase = useId();
  const [disconnecting, setDisconnecting] = useState(0); // how many: one tab's may still be going in another's
  const only = connections.length === 1 ? PROVIDERS[connections[0].provider] : null;

  // The panel on show and what it holds: connected or not.
  const shown = connections.find(({ provider }) => provider === tab) ?? connections[0];

  const panel = (connection: ApiChatConnection) => (
    <ProviderPanel
      projectId={projectId}
      connection={connection}
      onChange={(change) => onChange(connection.provider, change)}
      onStale={onStale}
      onDisconnecting={(busy) => setDisconnecting((n) => n + (busy ? 1 : -1))}
      notify={notify}
    />
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      className="chat-settings"
      title={
        only ? (
          <span className="chat-settings__title">
            <only.Icon size={18} />
            {only.label} reminders
          </span>
        ) : (
          'Chat reminders'
        )
      }
      subtitle="Reminders GrepThink posts to your team's channel."
      closeDisabled={disconnecting > 0}
      glideKey={`${shown.provider}:${shown.connected ? shown.state : 'none'}`}
      tabs={
        only ? undefined : (
          <Tabs
            idBase={idBase}
            ariaLabel="Chat services"
            tabs={connections.map(({ provider }) => {
              const { label, Icon } = PROVIDERS[provider];
              return { value: provider, label, icon: <Icon size={16} /> };
            })}
            value={tab}
            onChange={onTab}
          />
        )
      }
      footer={
        <Button onClick={onClose} disabled={disconnecting > 0}>
          Done
        </Button>
      }
    >
      {only
        ? panel(connections[0])
        : connections.map((connection) => (
            // Kept mounted, so a request that is under way in one tab outlives a look at another.
            <TabPanel
              key={connection.provider}
              value={connection.provider}
              active={connection.provider === tab}
              idBase={idBase}
              focusable={false}
              keepMounted
            >
              {panel(connection)}
            </TabPanel>
          ))}
    </Modal>
  );
}
