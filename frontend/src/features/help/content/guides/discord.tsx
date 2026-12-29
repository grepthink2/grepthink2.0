import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { DiscordIcon } from '@components/icons/BrandIcons';
import { Modal } from '@components/Modal/Modal';
import { Toggle } from '@components/Toggle/Toggle';
import { PROVIDERS, TOGGLES } from '@features/chat/chatModel';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { dialog, noop, SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'discord',
  title: 'Get Discord reminders',
  outcome: 'Meeting reminders posted in your team\'s Discord.',
  icon: 'MessageSquare',
  open: { to: '/app/my-project', label: 'My Project' },
  steps: [
    { text: 'Open **My Project** and press **Manage** on the **Chat reminders** card.', scene: 'discord-1' },
    { text: 'Press **Connect Discord** if you have Manage Server permission in your team\'s server.', scene: 'discord-2' },
    { text: 'Pick a channel in Discord, then switch reminders on or off under **Manage**.', scene: 'discord-3' },
  ],
};

const { label, connectNote } = PROVIDERS.discord;
const TITLE = (
  <span className="gt-scene-row" style={{ gap: 4 }}><DiscordIcon size={18} />{label} reminders</span>
);

export const scenes: Record<string, DrawnScene> = {
  'discord-1': {
    place: 'My Project',
    from: 'features/chat/ChatCard.tsx',
    says: ["TITLE = 'Chat reminders'", '> Manage </Button>', "'Not connected'"],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row gt-scene-row--spread">
              <h4 className="gt-scene-heading">Chat reminders</h4>
              <Button size="sm" variant="outline" data-spot="">Manage</Button>
            </div>
            <div className="gt-scene-row">
              <DiscordIcon size={16} />
              <span className="gt-scene-name">{label}</span>
              <span className="gt-scene-muted">Not connected</span>
            </div>
          </div>
        </Card>
      </Page>
    ),
  },
  'discord-2': {
    place: 'Discord reminders',
    from: 'features/chat/ProviderPanel.tsx',
    says: ["Get your team's reminders in a {label} channel. {connectNote}", 'Connect {label} </Button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Modal {...dialog} title={TITLE} width={460}>
        <div className="gt-scene-stack">
          <p style={{ margin: 0 }}>Get your team&apos;s reminders in a {label} channel. {connectNote}</p>
          <div className="gt-scene-row"><Button size="sm" data-spot="">Connect {label}</Button></div>
        </div>
      </Modal>
    ),
  },
  'discord-3': {
    place: 'Discord reminders',
    from: 'features/chat/ProviderPanel.tsx',
    says: ['TOGGLES.map', 'label={name}', 'description={when}'],
    spotlight: { target: SPOT, tag: 'Switch here', side: 'beside' },
    anchor: 'top',
    draw: () => (
      <Modal {...dialog} title={TITLE} width={460}>
        <div className="gt-scene-stack">
          {TOGGLES.slice(0, 3).map(({ key, label: name, when }, i) => (
            <div key={key} className="gt-scene-row">
              <div data-spot={i === 0 ? '' : undefined}><Toggle label={name} description={when} checked onChange={noop} /></div>
            </div>
          ))}
        </div>
      </Modal>
    ),
  },
};
