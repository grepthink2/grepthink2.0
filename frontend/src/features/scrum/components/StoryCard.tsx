import { Maximize2 } from 'lucide-react';
import { ProgressBar } from '@components/ProgressBar/ProgressBar';
import type { ApiScrumStory } from '@/lib/api';
import type { MemberMap, StoryOrderControl } from '../scrumTypes';
import { personOf, UNKNOWN_PERSON } from '../scrumTypes';
import { storyHours, storyProgressLabel, storyRollup, type ProgressUnit } from '../utils/rollups';
import { EstimateChip, PointsChip, UserPair } from './Chips';
import StoryOrderButtons from './StoryOrderButtons';

interface Props {
  story: ApiScrumStory;
  members: MemberMap;
  /** Selected as the board's story filter. */
  active?: boolean;
  onSelect?: () => void;
  /** Open the story's detail. Rendered as a sibling control, not nested —
   *  the card itself is a button (filter), and buttons can't contain buttons. */
  onOpen?: () => void;
  /** Move up and Move down beside the card, for a team member: siblings too, for the same reason. */
  order?: StoryOrderControl;
  /** What the board counts progress in: the label and the bar follow it. @default 'points' */
  progressUnit?: ProgressUnit;
  /** The bars drew on an earlier visit to the Board tab: this one mounts at its value. @default false */
  barDrawn?: boolean;
}

/**
 * User Story card with the derived task rollup + progress bar.
 *
 * The card body toggles the board's story filter; the corner control opens the
 * story detail. Those were the same gesture until 2026-09-10, when story detail
 * was only reachable by clicking one of the story's *tasks* — which is exactly
 * what now opens the task itself instead.
 */
export default function StoryCard({
  story, members, active = false, onSelect, onOpen, order, progressUnit = 'points', barDrawn = false,
}: Props) {
  const rollup = storyRollup(story, progressUnit);
  const hours = storyHours(story);
  const reporter = personOf(members, story.reporter_id, UNKNOWN_PERSON);
  const assignee = personOf(members, story.assignee_id);
  const card = (
    <button
      type="button"
      className={`gt-story${active ? ' gt-story--active' : ''}`}
      aria-pressed={active}
      onClick={onSelect}
    >
      <span className="gt-story__top">
        <span className="gt-story__key">{story.key}</span>
        {hours != null && <EstimateChip estimate={`${hours}h`} />}
        {story.points != null && <PointsChip points={story.points} />}
      </span>

      <span className="gt-story__title">{story.title}</span>

      <span className="gt-story__foot">
        <UserPair reporter={reporter} assignee={assignee} />
        <span className="gt-story__rollup">
          {storyProgressLabel(rollup, progressUnit)}
        </span>
      </span>

      <ProgressBar inline decorative value={rollup.percent} still={barDrawn} />
    </button>
  );

  if (!onOpen && !order) return card;
  return (
    <div className="story-slot">
      {order && (
        <StoryOrderButtons className="story-slot__order" storyId={story.id} storyKey={story.key} control={order} />
      )}
      {card}
      {onOpen && (
        <button
          type="button"
          className="story-slot__open"
          aria-label={`Open ${story.key}`}
          title={`Open ${story.key}`}
          onClick={onOpen}
        >
          <Maximize2 size={13} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
