import { useRef, type CSSProperties } from 'react';
import { Popover } from '@/components/Popover/Popover';
import { MemberRow } from '@features/app/components/Project/MemberRow';
import type { ProjectMember } from '@features/app/components/Project/projectMembers';
import type { Side } from './model';
import type { ContactCard } from './useContactCard';
import { personName, underName, type SideCount } from './words';

interface GraphNameProps {
  id: string;
  /** In full, for the accessible names. */
  name: string;
  shortName: string;
  side: Side;
  count: SideCount;
  /** The pill's colour. */
  color: string;
  rowHeight: number;
  narrow: boolean;
  picked: boolean;
  lit: boolean;
  /** In the lower half: the card opens upwards. */
  low: boolean;
  /** Without one (someone who left the team) there is no card. */
  member: ProjectMember | undefined;
  currentUserId: string | undefined;
  card: ContactCard;
  onPoint: (on: boolean) => void;
  onPress: () => void;
}

/** A person on one side of the graph: the name with its pill, one button, and the contact card a mouse opens. */
export function GraphName({
  id, name, shortName, side, count, color, rowHeight, narrow, picked, lit, low, member, currentUserId, card, onPoint, onPress,
}: GraphNameProps) {
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = !!member && card.open?.person === id && card.open.side === side;
  const note = underName(side, count, narrow);
  const bar = { '--bar': `${Math.min(52, rowHeight - 8)}px` } as CSSProperties;

  const close = () => {
    // Closed from inside the card (Esc on one of its links): the focus goes back to the name.
    const inside = document.activeElement !== button.current && root.current?.contains(document.activeElement);
    card.putAway();
    if (inside) button.current?.focus();
  };

  return (
    <span className="tsr-graph__row" style={{ height: rowHeight }}>
      <span
        ref={root}
        className="tsr-graph__who"
        style={bar}
        onPointerEnter={(e) => {
          card.enter(e, { person: id, side }, !!member);
          if (e.pointerType === 'mouse') onPoint(true);
        }}
        onPointerLeave={(e) => {
          card.leave(e);
          if (e.pointerType === 'mouse') onPoint(false);
        }}
      >
        <Popover
          open={open}
          onClose={close}
          placement={low ? 'top' : 'bottom'}
          align={side === 'from' ? 'start' : 'end'}
          size="sm"
          className="tsr-graph__card"
          role="dialog"
          aria-label={`Contact ${name}`}
          anchor={
            <button
              ref={button}
              type="button"
              className={[
                'tsr-graph__name',
                count.answers === 0 ? 'tsr-graph__name--none' : '',
                picked ? 'tsr-graph__name--picked' : '',
                lit ? 'tsr-graph__name--lit' : '',
              ].filter(Boolean).join(' ')}
              style={{ '--pill': color } as CSSProperties}
              onClick={() => {
                // A press is about the lines, so the card goes until the pointer comes back.
                card.putAway();
                onPress();
              }}
              // Focus lights what pointing lights, without the card. Only from the keyboard: a press focuses too.
              onFocus={(e) => {
                if (e.currentTarget.matches(':focus-visible')) onPoint(true);
              }}
              onBlur={() => onPoint(false)}
              aria-pressed={picked}
              aria-label={personName(name, side, count)}
            >
              <span className="tsr-graph__label">
                <b>{shortName}</b>
                {note && <small>{note}</small>}
              </span>
              <i className="tsr-graph__pill" />
            </button>
          }
        >
          {member && <MemberRow as="div" member={member} currentUserId={currentUserId} />}
        </Popover>
      </span>
    </span>
  );
}
