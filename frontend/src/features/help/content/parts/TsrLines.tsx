import { CHART_COLORS } from '@features/app/components/TSRS/chartColors';
import { sample } from '../sample';
import './parts.scss';

const ROW = 34; // px
const names = sample.members.map((name) => name.split(' ')[0]);
const middle = (row: number) => ROW * (row + 0.5);

/** The TSR graph, small: the team down both sides, and a line from who wrote to who it is about, in that person's colour. */
export function TsrLines() {
  const column = <div>{names.map((name) => <div key={name} className="gt-scene-lines__name" style={{ height: ROW }}>{name}</div>)}</div>;
  return (
    <div className="gt-scene-lines">
      {column}
      <svg viewBox={`0 0 100 ${ROW * names.length}`} preserveAspectRatio="none" style={{ height: ROW * names.length }} fill="none">
        {names.flatMap((writer, i) => names.map((about, j) => i !== j && (
          <path
            key={`${writer} ${about}`}
            d={`M0 ${middle(i)}C50 ${middle(i)} 50 ${middle(j)} 100 ${middle(j)}`}
            stroke={CHART_COLORS[j]}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        )))}
      </svg>
      {column}
    </div>
  );
}
