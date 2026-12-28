import { lazy, Suspense, useId, useState, type KeyboardEvent } from 'react';
import {
  AtSign, Bell, CalendarClock, Check, ClipboardList, FileCheck, FolderPlus, MailX, MessageSquareText, UserMinus,
  Shield, UserPen, UserPlus, UserRoundSearch, UserX, type LucideIcon,
} from 'lucide-react';
import { IconButton } from '@/components/IconButton/IconButton';
import { NewDot } from '@/components/NewDot/NewDot';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { formatFull, formatWhen, kindOf, type NotificationEntry, type NotificationIconKey } from '../notificationsModel';

// The Markdown parser is a chunk of its own: a message's text shows as written until it loads, then
// without its formatting marks.
const MessagePlainText = lazy(() =>
  import('@features/messages/components/MessageMarkdown').then((m) => ({ default: m.MessagePlainText })),
);

const ICONS: Record<NotificationIconKey, LucideIcon> = {
  message: MessageSquareText,
  mention: AtSign,
  userPlus: UserPlus,
  userSearch: UserRoundSearch,
  userX: UserX,
  folderPlus: FolderPlus,
  userMinus: UserMinus,
  fileCheck: FileCheck,
  roster: ClipboardList,
  mailX: MailX,
  userPen: UserPen,
  lateWindow: CalendarClock,
  scrumMaster: Shield,
  bell: Bell,
};

/**
 * The 32px tile that shows a notification's kind: a lucide outline on a soft tint. Every type has its
 * own icon; the tint only groups them (messages blue, team green, things to act on amber, documents
 * purple, the account grey). Decorative: the row says the kind in words.
 */
export function NotificationIcon({ type }: { type: string }) {
  const kind = kindOf(type);
  const Icon = ICONS[kind.icon];
  return (
    <span className={`gt-notif-kind gt-notif-kind--${kind.tone}`} aria-hidden="true">
      <Icon size={16} />
    </span>
  );
}

interface NotificationItemProps {
  entry: NotificationEntry;
  /** Its index in the whole list, which the panel's keyboard moves by. */
  index: number;
  /** The list's one tab stop: this row's button and its Mark read. */
  active: boolean;
  now: Date;
  timeZone?: string;
  onOpen: (entry: NotificationEntry) => void;
  onMarkRead: (entry: NotificationEntry) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>, index: number) => void;
}

/**
 * One row of the notifications panel: a notification, or in All a conversation's messages of one day.
 * The row is a button that opens it, named "<kind>, unread: <title>" and described by the body and
 * the "where · when" line. An unread row has the blue dot, a semibold title and Mark read; a read row
 * is quieter and has no button. One that turns read on show fades from the one look to the other, and keeps
 * the button's room so that its words do not wrap again. Focus is roving: the panel owns it, and finds rows by `data-row`.
 */
export function NotificationItem({ entry, index, active, now, timeZone, onOpen, onMarkRead, onKeyDown }: NotificationItemProps) {
  const id = useId();
  const kind = kindOf(entry.type);
  const [hadAction, setHadAction] = useState(entry.unread);
  if (entry.unread && !hadAction) setHadAction(true);
  const state = entry.unread ? 'unread' : 'read';
  const className = ['gt-notif', entry.unread ? 'gt-notif--unread' : 'gt-notif--read', entry.grouped ? 'gt-notif--group' : '']
    .filter(Boolean)
    .join(' ');
  const body = entry.type === 'message' ? (
    <Suspense fallback={entry.body}>
      <MessagePlainText body={entry.body} />
    </Suspense>
  ) : (
    entry.body
  );
  return (
    <div className={className} data-row={index}>
      <span className="gt-notif__dot"><SwapLabel name={state}>{entry.unread && <NewDot />}</SwapLabel></span>
      <button
        type="button"
        className="gt-notif__main"
        tabIndex={active ? 0 : -1}
        aria-labelledby={`${id}-t`}
        aria-describedby={entry.body ? `${id}-b ${id}-m` : `${id}-m`}
        onClick={() => onOpen(entry)}
        onKeyDown={(event) => onKeyDown(event, index)}
      >
        <NotificationIcon type={entry.type} />
        <span className="gt-notif__text">
          <span className="gt-notif__title" id={`${id}-t`}>
            <span className="gt-visually-hidden">{`${kind.label}${entry.unread ? ', unread' : ''}:`}</span>{' '}
            <SwapLabel name={state}><span className={`gt-notif__words gt-notif__words--${state}`}>{entry.title}</span></SwapLabel>
          </span>
          {entry.body && (
            <span className="gt-notif__body" id={`${id}-b`}>
              {entry.sender && `${entry.sender}: `}
              {body}
            </span>
          )}
          <span className="gt-notif__meta" id={`${id}-m`}>
            {entry.where && <span className="gt-notif__where">{entry.where}</span>}
            {entry.where && <span className="gt-notif__sep" aria-hidden="true">·</span>}
            <time className="gt-notif__time" dateTime={entry.created_at} title={formatFull(entry.created_at, timeZone)}>
              {formatWhen(entry.created_at, now, timeZone)}
            </time>
          </span>
        </span>
      </button>
      {hadAction && (
        <span className="gt-notif__actions">
          <SwapLabel name={state}>
            {entry.unread && (
              <IconButton
                size="sm"
                ariaLabel="Mark read"
                tooltipSide="left"
                tabIndex={active ? 0 : -1}
                onClick={() => onMarkRead(entry)}
                onKeyDown={(event) => onKeyDown(event, index)}
              >
                <Check size={16} />
              </IconButton>
            )}
          </SwapLabel>
        </span>
      )}
    </div>
  );
}
