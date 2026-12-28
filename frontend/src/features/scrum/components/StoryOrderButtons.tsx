import { OrderControls } from '@components/OrderControls/OrderControls';
import type { StoryOrderControl } from '../scrumTypes';

interface Props {
  storyId: string;
  /** "US-3": the buttons' names say which story they move. */
  storyKey: string;
  control: StoryOrderControl;
  /** Side by side, in a row, rather than one over the other. @default false */
  inline?: boolean;
  className?: string;
}

/**
 * Move up and Move down for one story of a list (a sprint's, or the backlog's), beside its card or
 * row: the keyboard and pointer way to set the team's priority order (there is no drag). `data-order-story`
 * lets the page find a moved story's buttons again, and `data-first` and `data-last` say which one is at its end.
 */
export default function StoryOrderButtons({ storyId, storyKey, control, inline, className }: Props) {
  const { onMove, first, last, busy } = control;
  return (
    <OrderControls
      name={storyKey}
      onMove={onMove}
      first={first}
      last={last}
      busy={busy}
      inline={inline}
      className={className}
      data-order-story={storyId}
      data-first={first || undefined}
      data-last={last || undefined}
    />
  );
}
