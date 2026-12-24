import type { GraphLine, TooltipPlace } from './geometry';
import { kindOf, QUESTIONS, type Question } from './model';
import { Stroke } from './Stroke';

interface GraphTooltipProps {
  id: string;
  line: GraphLine;
  /** "Ana Ruiz about Eli Tanaka". */
  title: string;
  /** How the answer relates to the others. */
  relation: string;
  question: Question;
  place: TooltipPlace;
}

/** One answer, beside the pointer: who, how much, what they wrote, and what it shares. */
export function GraphTooltip({ id, line, title, relation, question, place }: GraphTooltipProps) {
  return (
    <div className="tsr-tip" role="tooltip" id={id} style={place}>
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
