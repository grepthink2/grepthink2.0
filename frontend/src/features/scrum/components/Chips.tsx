import { ArrowRight, Clock, GitPullRequest } from 'lucide-react';
import { Avatar } from '@/components/Avatar/Avatar';
import { Tooltip, type TooltipProps } from '@components/Tooltip/Tooltip';
import { avatarName, type BoardPerson } from '../scrumTypes';
import { prLabel, prState } from '../utils/prLabel';

/**
 * Story-point chip — rounded square, mono numeral. `missing` draws a task that has no points as a faint
 * dashed "– pts" (the burnup counts in points only once every task has them). That text alone
 * reads as punctuation, so the chip carries a name; a plain span can't (aria-label is not allowed on
 * the generic role), hence the img role, as for any symbol that needs a text alternative. No `title`:
 * Chromium would expose it as a description repeating the name.
 */
export function PointsChip({ points, size = 'md', missing = false }: {
  points?: number | string;
  size?: 'sm' | 'md';
  missing?: boolean;
}) {
  if (missing) {
    return (
      <span className={`gt-points gt-points--${size} gt-points--missing`} role="img" aria-label="No points yet">
        – pts
      </span>
    );
  }
  return (
    <span className={`gt-points gt-points--${size}`} title="Story points">
      {points}
    </span>
  );
}

/**
 * Time-estimate chip — clock glyph + hours ("6h"; a story's is the sum of its tasks'). `missing` draws a
 * task without hours on a board that counts them as a faint dashed "– h", named as the dashed points
 * chip is (an img role, no `title`).
 */
export function EstimateChip({ estimate, missing = false }: { estimate?: string; missing?: boolean }) {
  if (missing) {
    return (
      <span className="gt-estimate gt-estimate--missing" role="img" aria-label="No hours estimate">
        – h
      </span>
    );
  }
  return (
    <span className="gt-estimate" title="Time estimate">
      <Clock size={11} aria-hidden="true" />
      {estimate}
    </span>
  );
}

/** Linked PR/MR chip. An unknown state renders gray rather than guessing. */
export function PRLinkChip({ prUrl, provider, state }: { prUrl: string; provider: string | null; state: string | null }) {
  const label = prLabel(prUrl, provider);
  if (!label) return null;
  const chipState = prState(state);
  return (
    <a
      className={`gt-prchip gt-prchip--${chipState}`}
      href={prUrl}
      target="_blank"
      rel="noreferrer"
      title={`${provider === 'gitlab' ? 'Merge request' : 'Pull request'} · ${state ?? 'state unknown'}`}
      onClick={(e) => e.stopPropagation()}
    >
      <GitPullRequest size={11} aria-hidden="true" />
      {label}
    </a>
  );
}

/** Reporter → assignee pair (tiny avatars with an arrow). */
/**
 * Reporter → assignee avatars. Hovering either names the person with the design
 * system's Tooltip, which shows at once; the browser's `title` waited about a second.
 * `tooltipSide` exists for rows inside a clipping container (the backlog), where a
 * bubble above the first row would be cut off.
 */
export function UserPair({
  reporter, assignee, size = 'xs', tooltipSide = 'top',
}: {
  reporter: BoardPerson;
  assignee: BoardPerson;
  /** xs 20px on cards and rows; sm 28px in the story modal. @default 'xs' */
  size?: 'xs' | 'sm';
  tooltipSide?: TooltipProps['side'];
}) {
  // Not focusable, and the avatars decorative: a screen reader hears each name once, from its
  // bubble ("Reporter: Tony Wu"). On the board's cards, which are the control (a button, or a
  // draggable card), that text is part of the card's accessible name, and a focusable span would
  // nest one control in another; in a backlog row and the story modal the bubble's text sits in
  // the reading order beside the pair.
  return (
    <span className="gt-userpair">
      <Tooltip content={`Reporter: ${reporter.name}`} side={tooltipSide} focusable={false}>
        <Avatar name={avatarName(reporter.name)} src={reporter.image_url ?? undefined} size={size} decorative />
      </Tooltip>
      <ArrowRight size={10} aria-hidden="true" />
      <Tooltip content={`Assignee: ${assignee.name}`} side={tooltipSide} focusable={false}>
        <Avatar name={avatarName(assignee.name)} src={assignee.image_url ?? undefined} size={size} decorative />
      </Tooltip>
    </span>
  );
}
