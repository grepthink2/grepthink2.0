/**
 * The Shared text section beside a graph: every shared text of the question, or the full texts of what
 * is picked. It is a warning when it reports something, and neutral otherwise.
 */
import { useRef, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { PersonLink } from '@/components/PersonLink/PersonLink';
import type { GraphPicture } from './geometry';
import { HowShared } from './HowShared';
import { kindOf, type Kind, type Labels, type Question, type TsrEntry, type TsrPart } from './model';
import { isPerson, litBy, type LinePick, type Pick } from './selection';
import { entryTitle, groupSentence, isOnly, matchOf, personNote, relationOf, sectionNote, type SideCount } from './words';
import './SharedText.scss';
import './TextMark.scss';

interface SharedTextProps {
  part: TsrPart;
  question: Question;
  labels: Labels;
  picture: GraphPicture;
  names: ReadonlyMap<string, string>;
  shortNames: ReadonlyMap<string, string>;
  /** The filter; empty shows everything. */
  show: readonly Kind[];
  picked: Pick | null;
  /** What a person has on the side they are picked on. */
  pickedCount: SideCount | null;
  /** The answers that light up with what is pointed at, unless that is what is picked. */
  echo: ReadonlySet<string> | null;
  /** The check on close calls is switched on. */
  checked: boolean;
  onPoint: (pick: LinePick | null) => void;
  onPick: (pick: LinePick) => void;
  onClear: () => void;
}

export function SharedText({
  part, question, labels, picture, names, shortNames, show, picked, pickedCount, echo, checked, onPoint, onPick, onClear,
}: SharedTextProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const labelOf = (e: TsrEntry) => labels.get(e.id)!;
  const passes = (kind: Kind) => show.length === 0 || show.includes(kind);

  const byPerson = !!picked && isPerson(picked);
  const line = picked && !isPerson(picked) ? part.entries.find((e) => e.id === picked.line) : undefined;
  const lit = picked ? litBy(picked, part.entries, labels) : new Set<string>();
  // A picked line shows all it shares text with, the filter aside: a reworded answer beside its match.
  const texts = part.entries
    .filter((e) => lit.has(e.id) && (!byPerson || passes(kindOf(labelOf(e)))))
    .sort((a, b) => Number(b === line) - Number(a === line));

  const groups = passes('shared') ? [...picture.groups].sort((a, b) => b[1].length - a[1].length) : [];
  const reworded = passes('reworded') ? part.entries.filter((e) => labelOf(e).label === 'reworded') : [];
  const sharing = groups.reduce((n, [, entries]) => n + entries.length, 0);

  const onlyRest = isOnly(show, 'rest');
  const warns = line ? kindOf(labelOf(line)) !== 'rest' : !picked && sharing + reworded.length > 0;
  let title: ReactNode = onlyRest ? 'Own words or too short' : 'Shared text';
  let note = sectionNote(sharing, reworded.length, show);
  if (picked && isPerson(picked)) {
    const person = { id: picked.person, name: names.get(picked.person)! };
    title = <>Feedback {picked.side} <PersonLink person={person} variant="inline" /></>;
    note = personNote(picked.side, pickedCount!, texts.length);
  } else if (line) {
    title = entryTitle(line, names);
    note = relationOf(line, part, labels, names);
  }

  const className = (ids: readonly string[]) =>
    `tsr-shared__item${echo && ids.some((id) => echo.has(id)) ? ' tsr-shared__item--lit' : ''}`;
  /** The button that was pressed goes with what it changes, so the focus moves to the heading that says the result. */
  const thenHeading = (act: () => void) => () => {
    heading.current?.focus();
    act();
  };
  /** Its number is here only: with one of them picked, the note above has it. */
  const summary = (key: string, first: TsrEntry, ids: string[], color: string | undefined, sentence: string, match: string) => (
    <li
      key={key}
      className={className(ids)}
      onPointerEnter={() => onPoint({ line: first.id })}
      onPointerLeave={() => onPoint(null)}
    >
      <div className="tsr-shared__top">
        <p className="tsr-shared__who"><i style={{ background: color }} /><span>{sentence}</span></p>
        <span className="tsr-shared__match">{match}</span>
      </div>
      <p className="tsr-shared__text tsr-shared__text--short">{first[question]}</p>
      <button
        type="button"
        className="tsr-shared__compare"
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) onPoint({ line: first.id });
        }}
        onBlur={() => onPoint(null)}
        onClick={thenHeading(() => onPick({ line: first.id }))}
      >
        Compare the {ids.length} texts
      </button>
    </li>
  );

  return (
    <div className={`tsr-shared${warns ? ' tsr-shared--warning' : ''}`}>
      <div className="tsr-shared__head">
        {warns && <TriangleAlert size={18} className="tsr-shared__icon" aria-hidden="true" />}
        <div className="tsr-shared__say">
          <div aria-live="polite">
            <h4 ref={heading} tabIndex={-1} className="tsr-shared__title">{title}</h4>
            <p className="tsr-shared__note">{note}</p>
          </div>
          {(warns || (!picked && !onlyRest)) && <HowShared checked={checked} />}
        </div>
        {picked && <Button size="sm" variant="ghost" onClick={thenHeading(onClear)}>Clear selection</Button>}
      </div>
      <ul className="tsr-shared__list">
        {picked
          ? texts.map((e) => {
              const kind = kindOf(labelOf(e));
              // A person's answers say which kind each is; a line's say it only where it isn't the picked one's.
              const marked = kind !== 'rest' && (byPerson || (line && kind !== kindOf(labelOf(line))));
              return (
                <li
                  key={e.id}
                  className={className([e.id])}
                  onPointerEnter={() => onPoint({ line: e.id, alone: true })}
                  onPointerLeave={() => onPoint(null)}
                >
                  <p className="tsr-shared__who">
                    <i style={{ background: picture.lines.find((l) => l.entry === e)?.color }} />
                    <span>{entryTitle(e, names)} <small>{e.percent}%</small></span>
                    {marked && <em className="tsr-mark">{kind === 'shared' ? 'Shared text' : 'Reworded'}</em>}
                  </p>
                  <p className="tsr-shared__text">{e[question] || '—'}</p>
                </li>
              );
            })
          : [
              ...groups.map(([group, entries]) =>
                summary(
                  `group ${group}`,
                  entries.find((e) => e.from === e.about) ?? entries[0],
                  entries.map((e) => e.id),
                  picture.groupColor.get(group),
                  groupSentence(entries, part.people, shortNames),
                  matchOf(entries.map(labelOf)),
                ),
              ),
              ...reworded.map((e) =>
                summary(
                  e.id,
                  e,
                  [e.id, labelOf(e).match!],
                  picture.personColor.get(e.about),
                  `${entryTitle(e, names)}, reworded`,
                  matchOf([labelOf(e)]),
                ),
              ),
            ]}
      </ul>
    </div>
  );
}
