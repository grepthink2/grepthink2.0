import type { ReactNode } from 'react';
import { PencilLine, Search, X } from 'lucide-react';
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
  id: 'messages-ta',
  title: 'Message someone',
  outcome: 'A message sent to a student, another TA or your instructor.',
  icon: 'MessageSquare',
  open: { to: '/app/messages', label: 'Messages' },
  steps: [
    { text: 'Open **Messages** and press the pencil, **New conversation**.', scene: 'messages-ta-1' },
    { text: 'Search for a name, then pick the person.', scene: 'messages-ta-2' },
    { text: 'Write your message, then press **Send**.', scene: 'messages-ta-3' },
  ],
};

const [rhea, jonah, mei] = sample.members;
const MESSAGE = 'Hi Mei, can we move Tuesday\'s meeting to 3:00?';

const person = (name: string, last?: string) => (
  <div key={name} className="gt-scene-row">
    <Avatar name={name} size="md" decorative />
    <div className="gt-scene-grow">
      <div className="gt-scene-name">{name}</div>
      {last && <div className="gt-scene-muted">{last}</div>}
    </div>
  </div>
);

/** The head of the conversations: its name, the search and the pencil, which is an × while the search for a person is open. */
const list = (newConversation: ReactNode, body: ReactNode) => (
  <Card>
    <div className="gt-scene-stack">
      <div className="gt-scene-row">
        <span className="gt-scene-heading gt-scene-grow">All Messages</span>
        <IconButton ariaLabel="Search conversations" tooltip={false}><Search size={18} /></IconButton>
        {newConversation}
      </div>
      {body}
    </div>
  </Card>
);

export const scenes: Record<string, DrawnScene> = {
  'messages-ta-1': {
    place: 'Messages',
    from: 'features/messages/components/NewConversationSearch.tsx',
    says: ['aria-label="New conversation" aria-haspopup="dialog"', '<PencilLineIcon'],
    spotlight: { target: SPOT, tag: 'Press', side: 'top', align: 'end' },
    draw: () => (
      <Page>
        {list(
          <IconButton ariaLabel="New conversation" tooltip={false} data-spot=""><PencilLine size={18} /></IconButton>,
          <>{person(rhea, 'Thanks, see you Tuesday!')}{person(jonah, 'The board is up to date now.')}</>,
        )}
      </Page>
    ),
  },
  'messages-ta-2': {
    place: 'Messages · New conversation',
    from: 'features/messages/components/NewConversationSearch.tsx',
    says: ['aria-label="New conversation"', 'Search classmates…', '<XIcon'],
    spotlight: { target: SPOT, tag: 'Type here', side: 'top' },
    draw: () => (
      <Page>
        {list(
          <IconButton ariaLabel="New conversation" tooltip={false}><X size={18} /></IconButton>,
          <>
            <div data-spot="" style={{ marginTop: 20 }}>
              <SearchField compact fullWidth label="New conversation" placeholder="Search classmates…" value="Mei" onChange={noop} />
            </div>
            {person(mei)}
          </>,
        )}
      </Page>
    ),
  },
  'messages-ta-3': {
    place: 'Messages',
    from: 'features/messages/components/MessageComposer.tsx',
    says: ["'Send'", '{length} / {MAX_CODEPOINTS}', 'MAX_CODEPOINTS = 1024'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div>
              <div className="gt-scene-heading">{mei}</div>
              <div className="gt-scene-muted">Starting a new conversation</div>
            </div>
            <Textarea label="Message" hideLabel rows={2} value={MESSAGE} onChange={noop} />
            <div className="gt-scene-row gt-scene-row--spread">
              <span className="gt-scene-muted">{MESSAGE.length} / 1024</span>
              <Button size="sm" data-spot="">Send</Button>
            </div>
          </div>
        </Card>
      </Page>
    ),
  },
};
