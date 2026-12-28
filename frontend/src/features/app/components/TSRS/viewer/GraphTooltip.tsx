import { useRef, useState } from 'react';
import { useHeld, usePresence } from '@/components/hooks/usePresence';
import type { GraphLine, TooltipPlace } from './geometry';
import { kindOf, QUESTIONS, type Question } from './model';
import { Stroke } from './Stroke';

export interface TooltipContent {
  line: GraphLine;
  /** "Ana Ruiz about Eli Tanaka". */
  title: string;
  /** How the answer relates to the others. */
  relation: string;
  question: Question;
  place: TooltipPlace;
}

/**
 * One answer, beside the pointer: who, how much, what they wrote, and what it shares. It fades in and out where it is.
 * From line to line, and back onto one while it leaves, it changes at once.
 */
export function GraphTooltip({ id, content }: { id: string; content: TooltipContent | null }) {
  const root = useRef<HTMLDivElement>(null);
  const open = content !== null;
  const { mounted, leaving } = usePresence(open, root);
  const shown = useHeld(content);

  /** It was still there when the pointer came to another line. */
  const [resumed, setResumed] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    // `leaving` is still the last commit's here.
    setResumed(open && leaving);
  }

  if (!mounted || !shown) return null;
  const { line, title, relation, question, place } = shown;
  return (
    <div
      ref={root}
      className={['tsr-tip', leaving ? 'tsr-tip--leaving' : resumed ? '' : 'tsr-tip--arriving'].filter(Boolean).join(' ')}
      role="tooltip"
      id={id}
      style={place}
    >
      <p className="tsr-tip__who">{title}</p>
      <p className="tsr-tip__share"><b>{line.entry.percent}%</b> contribution</p>
      <p className="tsr-tip__question">{QUESTIONS.find((q) => q.value === question)!.label}</p>
      <p className="tsr-tip__text">{line.entry[question] || '—'}</p>
      <p className="tsr-tip__relation">
        <Stroke kind={kindOf(line.label)} color={line.color} />
        {relation}
      </p>
    </div>
  );
}
