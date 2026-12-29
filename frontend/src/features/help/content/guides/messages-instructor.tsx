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
  id: 'messages-instructor',
  title: 'Message someone',
  outcome: 'A message sent to a student or a TA.',
  icon: 'MessageSquare',
  open: { to: '/app/messages', label: 'Messages' },
  steps: [
    { text: 'Open **Messages** and press the pencil beside **All Messages**.', scene: 'messages-instructor-1' },
    { text: 'Search for a student or a TA, then press their name.', scene: 'messages-instructor-2' },
    { text: 'Write your message, then press **Send**.', scene: 'messages-instructor-3' },
  ],
};

const { ta, members } = sample;
const [, jonah, mei] = members;
const MESSAGE = 'Hi Jonah, can you come to office hours on Tuesday?';
/** The page's list of conversations is this wide. */
const LIST = { width: 320, maxWidth: '100%' };

export const scenes: Record<string, DrawnScene> = {
  'messages-instructor-1': {
    place: 'Messages',
    from: 'features/messages/components/ConversationList.tsx',
    says: ['All Messages', '<NewConversationSearch />'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <Card style={LIST}>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <span className="gt-scene-heading gt-scene-grow">All Messages</span>
              <IconButton size="sm" ariaLabel="Search conversations" tooltip={false}><Search size={18} /></IconButton>
              <IconButton size="sm" ariaLabel="New conversation" tooltip={false} data-spot=""><PencilLine size={18} /></IconButton>
            </div>
            {[{ name: mei, last: 'You: See you then.' }, { name: ta, last: 'The scores are in.' }].map(({ name, last }) => (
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
  'messages-instructor-2': {
    place: 'New conversation',
    from: 'features/messages/components/NewConversationSearch.tsx',
    says: ['<PencilLineIcon', 'aria-label="New conversation"', 'Search classmates…'],
    spotlight: { target: SPOT, tag: 'Pick this', side: 'bottom' },
    draw: () => (
      <Page>
        <Card style={LIST}>
          <div className="gt-scene-stack" style={{ paddingBottom: 24 }}>
            <SearchField fullWidth label="Search classmates" placeholder="Search classmates…" value="Jonah" onChange={noop} />
            <div className="gt-scene-row" data-spot="">
              <Avatar name={jonah} size="md" decorative />
              <span className="gt-scene-name">{jonah}</span>
            </div>
          </div>
        </Card>
      </Page>
    ),
  },
  'messages-instructor-3': {
    place: 'Messages',
    from: 'features/messages/components/MessageComposer.tsx',
    says: ['{length} / {MAX_CODEPOINTS}', 'MAX_CODEPOINTS = 1024', ": 'Send'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack" style={{ paddingBottom: 16 }}>
            <div>
              <div className="gt-scene-heading">{jonah}</div>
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
