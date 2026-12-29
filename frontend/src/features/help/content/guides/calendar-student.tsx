import { Copy } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Input } from '@components/Input/Input';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { noop, SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'calendar-student',
  title: 'Add your calendar',
  outcome: 'Your GrepThink schedule inside your own calendar app.',
  icon: 'Settings',
  open: { to: '/app/settings/calendar', label: 'Settings · Calendar' },
  steps: [
    { text: 'Open **Settings**, then **Calendar**, and press **Create calendar link**.', scene: 'calendar-student-1' },
    { text: 'Press **Copy**, and keep the link to yourself.', scene: 'calendar-student-2' },
    { text: 'Follow the line for your calendar app, and paste the link there.', scene: 'calendar-student-3' },
  ],
};

const PLACE = 'Settings · Calendar';
const FROM = 'features/app/components/Settings/CalendarFeed.tsx';
const ABOUT = 'Subscribe to your TA meetings, team meetings, final reviews and office hours in Google, Apple or Outlook calendars.';
const LINK = 'https://www.grepthink.com/api/calendar/example.ics';

const APPS = [
  { app: 'Google Calendar', how: 'On the website: Other calendars → From URL, then paste the link.' },
  { app: 'Apple Calendar', how: 'File → New Calendar Subscription, then paste the link.' },
  { app: 'Outlook', how: 'Add calendar → Subscribe from web, then paste the link.' },
];

/** The words of the page run on: the muted line of the parts does not wrap. */
const wraps = { margin: 0, whiteSpace: 'normal' } as const;

export const scenes: Record<string, DrawnScene> = {
  'calendar-student-1': {
    place: PLACE,
    from: FROM,
    says: ['> Calendar </h3>', ABOUT, '> Create calendar link </Button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <h4 className="gt-scene-heading">Calendar</h4>
            <p className="gt-scene-muted" style={wraps}>{ABOUT}</p>
            <div className="gt-scene-row"><Button data-spot="">Create calendar link</Button></div>
          </div>
        </Card>
      </Page>
    ),
  },
  'calendar-student-2': {
    place: PLACE,
    from: FROM,
    says: ['> Calendar </h3>', 'label="Your calendar link"', '/>Copy</>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <h4 className="gt-scene-heading">Calendar</h4>
            <div className="gt-scene-row" style={{ alignItems: 'flex-end', marginBottom: 24 }}>
              <div className="gt-scene-grow"><Input label="Your calendar link" value={LINK} readOnly onChange={noop} /></div>
              <Button variant="outline" data-spot="" iconLeft={<Copy size={16} />}>Copy</Button>
            </div>
          </div>
        </Card>
      </Page>
    ),
  },
  'calendar-student-3': {
    place: PLACE,
    from: FROM,
    says: [
      '<strong>Google Calendar</strong> (on the website): Other calendars → From URL, then paste the link.',
      '<strong>Apple Calendar</strong>: File → New Calendar Subscription, then paste the link.',
      '<strong>Outlook</strong>: Add calendar → Subscribe from web, then paste the link.',
    ],
    spotlight: { target: SPOT, tag: 'Pick yours' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack" style={{ marginTop: 20 }}>
            {APPS.map(({ app, how }, i) => (
              <div key={app} data-spot={i === 0 ? '' : undefined}>
                <div className="gt-scene-name">{app}</div>
                <p className="gt-scene-muted" style={wraps}>{how}</p>
              </div>
            ))}
          </div>
        </Card>
      </Page>
    ),
  },
};
