import { PencilLine, Search } from 'lucide-react';
import { Avatar } from '@components/Avatar/Avatar';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { IconButton } from '@components/IconButton/IconButton';
import { SearchField } from '@components/SearchField/SearchField';
import { Textarea } from '@components/Textarea/Textarea';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'messages-student',
  title: 'Message someone',
  outcome: 'A message sent to a classmate, your TA or your instructor.',
  icon: 'MessageSquare',
  open: { to: '/app/messages', label: 'Messages' },
  steps: [
    { text: 'Open **Messages** and press the pencil above your conversations.', scene: 'messages-student-1' },
    { text: 'Search for a classmate, your TA or your instructor, and pick them.', scene: 'messages-student-2' },
    { text: 'Write your message, then press **Send**.', scene: 'messages-student-3' },
  ],
};

const { ta, members: [, jonah, mei, tomas] } = sample;
const BODY = 'Hi! Could we go over our sprint report on Tuesday?';
/** What the search "ma" finds. */
const FOUND = [ta, tomas];

export const scenes: Record<string, DrawnScene> = {
  'messages-student-1': {
    place: 'Messages',
    from: 'features/messages/components/ConversationList.tsx',
    says: ['>All Messages</Fade>', "'Search conversations'", '<NewConversationSearch />', "'You: '"],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <h4 className="gt-scene-heading gt-scene-grow">All Messages</h4>
              <IconButton ariaLabel="Search conversations" tooltip={false}><Search size={18} /></IconButton>
              <IconButton ariaLabel="New conversation" tooltip={false} data-spot=""><PencilLine size={18} /></IconButton>
            </div>
            {[[jonah, 'You: I moved the demo'], [mei, 'The login page is ready']].map(([name, last]) => (
              <div key={name} className="gt-scene-row">
                <Avatar name={name} size="md" decorative />
                <div className="gt-scene-grow">
                  <div className="gt-scene-name">{name}</div>
                  <div className="gt-scene-muted">{last}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </Page>
    ),
  },
  'messages-student-2': {
    place: 'New conversation',
    from: 'features/messages/components/NewConversationSearch.tsx',
    says: ['aria-label="New conversation"', '<PencilLineIcon size={18} />', 'Search classmates…', 'contacts.map'],
    spotlight: { target: SPOT, tag: 'Pick one', side: 'beside' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <SearchField compact fullWidth label="Search classmates" placeholder="Search classmates…" value="ma" onChange={noop} />
            {FOUND.map((name) => (
              <div key={name} className="gt-scene-row">
                <div className="gt-scene-row" data-spot={name === ta ? '' : undefined}>
                  <Avatar name={name} size="md" decorative />
                  <span className="gt-scene-name">{name}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </Page>
    ),
  },
  'messages-student-3': {
    place: 'Messages',
    from: 'features/messages/components/MessageComposer.tsx',
    says: ['Send a message...', '{length} / {MAX_CODEPOINTS}', 'MAX_CODEPOINTS = 1024', "'Send'"],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div>
              <div className="gt-scene-heading">{ta}</div>
              <div className="gt-scene-muted">Starting a new conversation</div>
            </div>
            <Textarea hideLabel label="Message" placeholder="Send a message..." value={BODY} onChange={noop} rows={2} />
            <div className="gt-scene-row gt-scene-row--spread" style={{ marginTop: 16 }}>
              <span className="gt-scene-muted">{BODY.length} / 1024</span>
              <Button size="sm" data-spot="">Send</Button>
            </div>
          </div>
        </Card>
      </Page>
    ),
  },
};
