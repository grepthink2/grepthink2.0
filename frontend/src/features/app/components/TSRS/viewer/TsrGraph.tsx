/**
 * The Graph view of one team's TSR: who wrote about whom, the question under it, and the Shared text
 * section. What is picked, pointed at and open (a contact card, a tooltip) is kept here.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { settled } from '@/components/hooks/motion';
import { whenOnScreen } from '@/components/hooks/whenOnScreen';
import { SegmentedControl } from '@/components/SegmentedControl/SegmentedControl';
import { useMeasuredWidth } from '@features/analytics/utils/useMeasuredWidth';
import type { ProjectMember } from '@features/app/components/Project/projectMembers';
import { drawGraph, NARROW_WIDTH, placeTooltip, type GraphLine, type TooltipPlace } from './geometry';
import { GraphDrawing } from './GraphDrawing';
import { GraphName } from './GraphName';
import { GraphTooltip } from './GraphTooltip';
import { countOf, kindOf, labelsOf, QUESTIONS, type Kind, type Labels, type PartChecks, type Question, type Side, type TsrPart } from './model';
import { endKey, isPerson, litBy, litEnds, samePick, type LinePick, type Pick } from './selection';
import { SharedText } from './SharedText';
import { useContactCard } from './useContactCard';
import { entryTitle, fullNames, lineName, relationOf, shortNames, type SideCount } from './words';
import './TsrGraph.scss';

/** The section stands beside the graph from this width, in pixels, and under it below. */
const BESIDE_WIDTH = 900;

interface TsrGraphProps {
  part: TsrPart;
  /** The TSR's title. */
  title: string;
  question: Question;
  onQuestion: (question: Question) => void;
  /** The filter; empty shows everything. */
  show: readonly Kind[];
  checks: PartChecks | undefined;
  /** The check on close calls is switched on. */
  checked: boolean;
  /** Its answers are still to come: the names show, the lines wait. */
  waiting: boolean;
  /** The team's members, by id; someone who left has none. */
  members: ReadonlyMap<string, ProjectMember>;
  currentUserId: string | undefined;
  /** The lines draw themselves in, and `onDrawn` says when they have. */
  animate: boolean;
  onDrawn: () => void;
}

export function TsrGraph({
  part, title, question, onQuestion, show, checks, checked, waiting, members, currentUserId, animate, onDrawn,
}: TsrGraphProps) {
  const { people, entries } = part;
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const whole = useMeasuredWidth(root, 1000, 200);
  const width = useMeasuredWidth(box, 420, 120);
  const narrow = whole <= NARROW_WIDTH;
  const tipId = useId();

  const labels = labelsOf(part, question, checks?.[question]);
  const names = useMemo(() => fullNames(people), [people]);
  const shorts = useMemo(() => shortNames(people), [people]);
  const picture = useMemo(() => drawGraph(people, entries, labels, width, narrow), [people, entries, labels, width, narrow]);

  // Labels that change while the lines draw in end the drawing: a line that turns dashed would start over.
  const [drawnWith, setDrawnWith] = useState<Labels | null>(null);
  if (animate && !waiting && drawnWith === null) setDrawnWith(labels);
  const drawing = animate && (waiting || drawnWith === labels);
  /** The drawing has begun: until then its lines are out of sight. */
  const [begun, setBegun] = useState(false);
  /** Lines that were away for the check's answers come back together, in a fade. */
  const [waited, setWaited] = useState(waiting);
  if (waiting && !waited) setWaited(true);

  const [selected, setSelected] = useState<Pick | null>(null);
  const [pointed, setPointed] = useState<Pick | null>(null);
  const [tip, setTip] = useState<{ line: string; place: TooltipPlace } | null>(null);
  const card = useContactCard();

  // Another question has other texts: what was picked there goes.
  const [askedAbout, setAskedAbout] = useState(question);
  if (askedAbout !== question) {
    setAskedAbout(question);
    setSelected(null);
    setPointed(null);
    setTip(null);
  }
  const passes = (id: string) => show.length === 0 || show.includes(kindOf(labels.get(id)!));
  // So does a line that the filter hides.
  if (selected && !isPerson(selected) && !passes(selected.line)) setSelected(null);

  // The lines wait until they are on screen, and until the card they are in has arrived.
  useEffect(() => {
    if (!animate || waiting) return undefined;
    let current = true;
    const lines = box.current!;
    const cancel = whenOnScreen(lines, () => {
      const card = lines.closest('.tsr-section');
      void (card ? settled(card) : Promise.resolve()).then(() => {
        if (current) setBegun(true);
      });
    });
    return () => {
      current = false;
      cancel();
    };
  }, [animate, waiting]);
  // They are drawn when the browser says the last one is: at once when there are none, or no motion.
  useEffect(() => {
    if (!animate || waiting || !begun) return undefined;
    let current = true;
    const marks = Array.from(box.current!.querySelectorAll('.tsr-line__ink, .tsr-line__ring'));
    void Promise.all(marks.map(settled)).then(() => {
      if (current) onDrawn();
    });
    return () => {
      current = false;
    };
  }, [animate, waiting, begun, onDrawn]);

  const { putAway } = card;
  const holding = selected !== null || tip !== null;
  useEffect(() => {
    if (!holding) return undefined;
    // An open contact card or ⓘ takes Esc before this and keeps it. One inside a dialog is the dialog's.
    const letGo = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      setSelected(null);
      setPointed(null);
      setTip(null);
      putAway();
    };
    document.addEventListener('keydown', letGo);
    return () => document.removeEventListener('keydown', letGo);
  }, [holding, putAway]);

  const tipOpen = tip !== null;
  useEffect(() => {
    if (!tipOpen) return undefined;
    // A finger never leaves a line, so a tap anywhere else closes its tooltip.
    const tapAway = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && !(e.target as Element).closest('.tsr-graph__drawing')) setTip(null);
    };
    document.addEventListener('pointerdown', tapAway);
    return () => document.removeEventListener('pointerdown', tapAway);
  }, [tipOpen]);

  const linesOf = (pick: Pick | null) => (pick ? litBy(pick, entries, labels) : new Set<string>());
  const focus = pointed ?? selected;
  const lit = linesOf(focus);
  const shownLit = new Set([...lit].filter(passes));
  const pickedName = selected && isPerson(selected) ? endKey(selected.side, selected.person) : null;
  // A person picked keeps the stronger tint; the soft one is for what is pointed at, or a picked line's two ends.
  const ends = litEnds(pointed ?? (pickedName ? null : selected), shownLit, entries);

  const counts = useMemo(() => {
    const missing = new Set(part.missing.map((p) => p.id));
    const of = (id: string, side: Side): SideCount => {
      const mine = entries.filter((e) => e[side] === id);
      return {
        answers: mine.length,
        shared: mine.filter((e) => labels.get(e.id)!.label === 'shared').length,
        due: mine.length > 0 || missing.has(id),
      };
    };
    return new Map(people.flatMap(({ id }) => [[endKey('from', id), of(id, 'from')], [endKey('about', id), of(id, 'about')]]));
  }, [part.missing, people, entries, labels]);

  const point = (line: GraphLine | null, x: number, y: number) => {
    setPointed(line && { line: line.entry.id });
    setTip(line && { line: line.entry.id, place: placeTooltip(box.current!.getBoundingClientRect(), x, y) });
  };
  const press = (line: GraphLine | null, at: { x: number; y: number; touch: boolean }) => {
    putAway();
    if (!line) {
      setSelected(null);
      setTip(null);
      return;
    }
    const pick: LinePick = { line: line.entry.id };
    const again = samePick(selected, pick);
    setSelected(again ? null : pick);
    if (!at.touch) return;
    setPointed(null);
    if (again) setTip(null);
    else setTip({ line: line.entry.id, place: placeTooltip(box.current!.getBoundingClientRect(), at.x, at.y) });
  };

  const tipLine = tip && !waiting && passes(tip.line) ? picture.lines.find((l) => l.entry.id === tip.line) : undefined;
  const column = (side: Side) => (
    <div className={`tsr-graph__names tsr-graph__names--${side}`}>
      <span className="tsr-graph__side">
        {side === 'from' ? (narrow ? 'Gives' : 'Gives feedback') : narrow ? 'Receives' : 'Receives feedback'}
      </span>
      {people.map(({ id, name }, i) => {
        const me: Pick = { person: id, side };
        const key = endKey(side, id);
        const count = counts.get(key)!;
        return (
          <GraphName
            key={id}
            id={id}
            name={name}
            shortName={shorts.get(id)!}
            side={side}
            count={count}
            color={side === 'about' && count.answers > 0 ? picture.personColor.get(id)! : 'var(--gt-text-primary)'}
            rowHeight={picture.rowHeight}
            narrow={narrow}
            picked={pickedName === key}
            lit={ends.has(key)}
            low={i >= people.length / 2}
            member={members.get(id)}
            currentUserId={currentUserId}
            card={card}
            onPoint={(on) => setPointed((had) => (on ? me : samePick(had, me) ? null : had))}
            onPress={() => setSelected(samePick(selected, me) ? null : me)}
          />
        );
      })}
    </div>
  );

  return (
    <div ref={root} className={`tsr-graph${whole < BESIDE_WIDTH ? ' tsr-graph--stacked' : ''}`}>
      <div>
        <div className={`tsr-graph__columns${drawing ? ' tsr-graph__columns--drawing' : ''}${drawing && !begun ? ' tsr-graph__columns--held' : ''}`}>
          {column('from')}
          <div ref={box} className="tsr-graph__lines" style={{ minHeight: picture.height }}>
            {!waiting && (
              <GraphDrawing
                picture={picture}
                width={width}
                isShown={(l) => passes(l.entry.id)}
                lit={focus && lit}
                first={linesOf(selected)}
                tipLine={tipLine?.entry.id ?? null}
                tipId={tipId}
                nameOf={(l) => lineName(l.entry, l.label, names)}
                drawing={drawing}
                fadeIn={waited && !drawing}
                onPoint={point}
                onFocusLine={point}
                onPress={press}
              />
            )}
            <GraphTooltip
              id={tipId}
              content={tip && tipLine ? {
                line: tipLine,
                title: entryTitle(tipLine.entry, names),
                relation: relationOf(tipLine.entry, part, labels, names),
                question,
                place: tip.place,
              } : null}
            />
          </div>
          {column('about')}
        </div>
        <div className="tsr-graph__question">
          <SegmentedControl
            ariaLabel={`Question, ${title}`}
            value={question}
            onChange={onQuestion}
            options={QUESTIONS.map(({ value, label }) => {
              const shared = countOf(part, 'shared', {}, value);
              return { value, label: <>{label}{shared > 0 && <small> {shared} shared</small>}</> };
            })}
          />
        </div>
      </div>
      <SharedText
        part={part}
        question={question}
        labels={labels}
        picture={picture}
        names={names}
        shortNames={shorts}
        show={show}
        picked={selected}
        pickedCount={pickedName ? counts.get(pickedName)! : null}
        echo={pointed && !samePick(pointed, selected) ? lit : null}
        checked={checked}
        onPoint={setPointed}
        onPick={(pick) => {
          putAway();
          setSelected(pick);
          setPointed(null);
        }}
        onClear={() => {
          putAway();
          setSelected(null);
          setPointed(null);
        }}
      />
    </div>
  );
}
