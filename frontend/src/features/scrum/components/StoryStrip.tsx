import { useEffectEvent, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { usePresence } from '@components/hooks/usePresence';
import { useKeptItems } from '@features/app/hooks/useKeptItems';
import type { ApiScrumStory } from '@/lib/api';
import { useBoardOrder } from '../hooks/useBoardOrder';
import StoryCard from './StoryCard';
import './StoryStrip.scss';

interface Props {
  /** The sprint's stories, in order. */
  stories: ApiScrumStory[];
  /** What a story's card needs beside the story itself. */
  cardProps: (story: ApiScrumStory, index: number) => Omit<ComponentProps<typeof StoryCard>, 'story'>;
  /** The story the person on this page just moved: it settles last, ringed. */
  moved: string | null;
  /** A dialog is over the board: a story takes its place at once. */
  covered: boolean;
}

interface CellProps {
  id: string;
  open: boolean;
  added: boolean;
  onArrived: () => void;
  onLeft: () => void;
  children: ReactNode;
}

/** One story's place in the grid. It stays until the strip drops it: the others glide from where they were beside it. */
function Cell({ id, open, added, onArrived, onLeft, children }: CellProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted } = usePresence(open, ref);
  const left = useEffectEvent(onLeft);
  useLayoutEffect(() => {
    if (!mounted) left();
  }, [mounted]);
  return (
    <div
      ref={ref}
      data-reorder-id={id}
      className={['story-strip__cell', !open ? 'story-strip__cell--leaving' : added && 'story-strip__cell--added'].filter(Boolean).join(' ')}
      onAnimationEnd={(e) => { if (added && e.target === e.currentTarget) onArrived(); }}
    >
      {children}
    </div>
  );
}

const idOf = (story: ApiScrumStory) => story.id;

/**
 * The sprint's story cards in a grid. One that joins or leaves the sprint fades, and the others glide to their new
 * places. Give it the sprint as its `key`: another sprint's cards are there at once.
 */
export default function StoryStrip({ stories, cardProps, moved, covered }: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  const { kept, drop, arrived } = useKeptItems(stories, idOf);
  useBoardOrder(gridRef, { order: kept.map(({ id }) => id).join(' '), moved, covered });
  if (kept.length === 0) return null;
  return (
    <div className="scrum-board__stories" ref={gridRef}>
      {kept.map(({ id, item, open, added }) => (
        <Cell key={id} id={id} open={open} added={added} onArrived={() => arrived(id)} onLeft={() => drop(id)}>
          <StoryCard story={item} {...cardProps(item, stories.findIndex((s) => s.id === id))} />
        </Cell>
      ))}
    </div>
  );
}
