import { CalendarDays, Copy, Mail, Plug, Settings, UserPen } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import type { DrawnScene, Guide } from '../../guideTypes';
import { dialog, SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'calendar-ta',
  title: 'Add your calendar',
  outcome: 'Your GrepThink schedule inside your own calendar app.',
  icon: 'Settings',
  open: { to: '/app/settings/calendar', label: 'Settings · Calendar' },
  steps: [
    { text: 'Open **Settings**, choose **Calendar** and press **Create calendar link**.', scene: 'calendar-ta-1' },
    { text: 'Press **Copy**, and keep the link to yourself.', scene: 'calendar-ta-2' },
    { text: 'Follow the line for your calendar app, and paste the link there.', scene: 'calendar-ta-3' },
  ],
};

const SECTION = 'features/app/components/Settings/CalendarFeed.tsx';
const LINK = 'https://www.grepthink.com/api/calendar/example.ics';

const SECTIONS = [
  { label: 'Profile', Icon: UserPen },
  { label: 'General', Icon: Settings },
  { label: 'Email', Icon: Mail },
  { label: 'Calendar', Icon: CalendarDays },
  { label: 'Connected apps', Icon: Plug },
];

/** The sections of Settings, Calendar chosen. */
const nav = (
  <div className="gt-scene-wide" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
    {SECTIONS.map(({ label, Icon }) => (
      <span
        key={label}
        className="gt-scene-row gt-scene-name"
        style={{
          gap: 8,
          padding: 8,
          borderRadius: 'var(--gt-radius-sm)',
          ...(label === 'Calendar' && { background: 'var(--gt-primary-soft)', color: 'var(--gt-primary-text)' }),
        }}
      >
        <Icon size={16} />
        {label}
      </span>
    ))}
  </div>
);

const link = (marked = false) => (
  <div className="gt-scene-row" style={{ alignItems: 'flex-end' }}>
    <div className="gt-scene-grow"><Input label="Your calendar link" value={LINK} readOnly /></div>
    <Button variant="outline" iconLeft={<Copy size={16} />} data-spot={marked ? '' : undefined}>Copy</Button>
  </div>
);

const APPS = [
  { app: 'Google Calendar', how: ' (on the website): Other calendars → From URL, then paste the link.' },
  { app: 'Apple Calendar', how: ': File → New Calendar Subscription, then paste the link.' },
  { app: 'Outlook', how: ': Add calendar → Subscribe from web, then paste the link.' },
];

const apps = (marked = false) => (
  <ul
    data-spot={marked ? '' : undefined}
    style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: '19px', color: 'var(--gt-text-secondary)' }}
  >
    {APPS.map(({ app, how }) => <li key={app}><strong>{app}</strong>{how}</li>)}
  </ul>
);

export const scenes: Record<string, DrawnScene> = {
  'calendar-ta-1': {
    place: 'Settings · Calendar',
    from: SECTION,
    says: ['> Calendar </h3>', 'Subscribe to your TA meetings, team meetings, final reviews and office hours', '> Create calendar link </Button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Settings" width={480}>
        <div className="gt-scene-row" style={{ alignItems: 'flex-start', gap: 20 }}>
          {nav}
          <div className="gt-scene-stack">
            <span className="gt-scene-heading">Calendar</span>
            <div className="gt-scene-muted" style={{ whiteSpace: 'normal' }}>
              Subscribe to your TA meetings, team meetings, final reviews and office hours.
            </div>
            <div><Button data-spot="">Create calendar link</Button></div>
          </div>
        </div>
      </Modal>
    ),
  },
  'calendar-ta-2': {
    place: 'Settings · Calendar',
    from: SECTION,
    says: ['label="Your calendar link"', '<Copy size={16} />Copy<', ...APPS.map(({ app }) => app)],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Calendar" width={460}>
        <div className="gt-scene-stack">{link(true)}{apps()}</div>
      </Modal>
    ),
  },
  'calendar-ta-3': {
    place: 'Settings · Calendar',
    from: SECTION,
    says: ['label="Your calendar link"', ...APPS.map(({ app, how }) => `<strong>${app}</strong>${how}`)],
    spotlight: { target: SPOT, tag: 'Pick one', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} title="Calendar" width={460}>
        <div className="gt-scene-stack" style={{ gap: 40 }}>{link()}{apps(true)}</div>
      </Modal>
    ),
  },
};
