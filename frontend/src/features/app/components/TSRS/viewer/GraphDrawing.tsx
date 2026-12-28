import { useId, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { nearestLine, type GraphLine, type GraphPicture } from './geometry';

interface GraphDrawingProps {
  picture: GraphPicture;
  width: number;
  /** Whether a line passes the filter; the others fade out and can't be held. */
  isShown: (line: GraphLine) => boolean;
  /** The lines that light up; null when nothing is picked or pointed at, and all do. */
  lit: ReadonlySet<string> | null;
  /** Those of the pick answer the pointer first. */
  first: ReadonlySet<string>;
  /** The line the tooltip is about, and the tooltip's id. */
  tipLine: string | null;
  tipId: string;
  nameOf: (line: GraphLine) => string;
  /** The lines draw themselves in. */
  drawing: boolean;
  /** All the lines fade in together. Read when the drawing mounts. */
  fadeIn: boolean;
  /** A mouse is at a line (or at none), at this point in the window. */
  onPoint: (line: GraphLine | null, x: number, y: number) => void;
  /** Keyboard focus is on a line, whose middle is at this point; null when it leaves. */
  onFocusLine: (line: GraphLine | null, x: number, y: number) => void;
  /** A line, or the space between them, was pressed. `touch`: by a finger, which has no hover. */
  onPress: (line: GraphLine | null, at: { x: number; y: number; touch: boolean }) => void;
}

const DASHES = '9 6';

/**
 * The lines of a graph, givers on the left. The pointer takes the nearest one within reach, so thin
 * lines are as easy to hold as thick ones; over each line lies an unseen one that is its button.
 */
export function GraphDrawing({
  picture, width, isShown, lit, first, tipLine, tipId, nameOf, drawing, fadeIn, onPoint, onFocusLine, onPress,
}: GraphDrawingProps) {
  const maskId = useId();
  const [fades] = useState(fadeIn);
  /** The kind of pointer pressed last: a click event doesn't say it in every browser. */
  const pointer = useRef('mouse');
  /** The line a mouse is at, null for none; undefined while it is not over the drawing. */
  const under = useRef<string | null | undefined>(undefined);

  const topFirst = picture.drawn.filter(isShown).reverse();
  const lineAt = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return nearestLine(topFirst, e.clientX - box.left, e.clientY - box.top, (l) => first.has(l.entry.id));
  };
  /** What a press takes: with a mouse the line it is at, whose tooltip shows, wherever the click is rounded to. */
  const lineToPress = (e: MouseEvent<SVGSVGElement>) => {
    if (pointer.current === 'touch' || under.current === undefined) return lineAt(e);
    return under.current === null ? null : (topFirst.find((l) => l.entry.id === under.current) ?? lineAt(e));
  };

  return (
    <svg
      width={width}
      height={picture.height}
      role="group"
      aria-label="Who gave feedback to whom"
      className={`tsr-graph__drawing${tipLine ? ' tsr-graph__drawing--near' : ''}${fades ? ' tsr-graph__drawing--fades' : ''}`}
      onPointerDown={(e) => { pointer.current = e.pointerType; }}
      onPointerMove={(e: PointerEvent<SVGSVGElement>) => {
        if (e.pointerType === 'touch') return;
        const line = lineAt(e);
        under.current = line && line.entry.id;
        onPoint(line, e.clientX, e.clientY);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'touch') return;
        under.current = undefined;
        onPoint(null, 0, 0);
      }}
      onClick={(e) => onPress(lineToPress(e), { x: e.clientX, y: e.clientY, touch: pointer.current === 'touch' })}
    >
      {picture.drawn.map((line) => {
        const { entry, label, path, color, ring } = line;
        const dashed = label.label === 'reworded';
        const turn = { '--turn': line.turn } as CSSProperties;
        const look = !isShown(line) ? ' tsr-line--off' : lit && !lit.has(entry.id) ? ' tsr-line--dim' : '';
        const mask = `${maskId}-${entry.id}`;
        // A solid line draws in by its own dash; a dashed one is uncovered by a solid mask.
        const ink = { pathLength: 1, className: 'tsr-line__ink', style: turn };
        return (
          <g key={entry.id} className={`tsr-line${look}`}>
            {dashed && drawing && (
              <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={picture.height}>
                <path d={path} fill="none" stroke="white" strokeWidth={line.width + 2} {...ink} />
              </mask>
            )}
            <path
              d={path}
              fill="none"
              stroke={color}
              strokeWidth={line.width + (tipLine === entry.id ? 1.5 : 0)}
              strokeDasharray={dashed ? DASHES : undefined}
              mask={dashed && drawing ? `url(#${mask})` : undefined}
              {...(!dashed && drawing ? ink : {})}
            />
            {ring && (
              <circle
                cx={ring[0]}
                cy={ring[1]}
                r={4.5}
                fill="var(--gt-surface)"
                stroke="var(--gt-text-primary)"
                strokeWidth={1.5}
                className="tsr-line__ring"
                style={turn}
              />
            )}
          </g>
        );
      })}
      {picture.lines.filter(isShown).map((line) => (
        <path
          key={line.entry.id}
          d={line.path}
          className="tsr-line__button"
          tabIndex={0}
          role="button"
          aria-describedby={tipLine === line.entry.id ? tipId : undefined}
          aria-label={nameOf(line)}
          onFocus={(e) => {
            if (!e.currentTarget.matches(':focus-visible')) return;
            const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
            const [x, y] = line.points[20];
            onFocusLine(line, box.left + x, box.top + y);
          }}
          onBlur={() => {
            // A press elsewhere takes the focus: what the mouse is at by then stays.
            if (tipLine === line.entry.id) onFocusLine(null, 0, 0);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            onPress(line, { x: 0, y: 0, touch: false });
          }}
        />
      ))}
    </svg>
  );
}
