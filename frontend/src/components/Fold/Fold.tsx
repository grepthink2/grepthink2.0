import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { canAnimate, settled } from '@/components/hooks/motion';
import { useHeld, usePresence } from '@/components/hooks/usePresence';
import './Fold.scss';

export interface FoldProps {
  open: boolean;
  /** Plays the arrival on its first render too: a row just added to a list. @default false */
  appear?: boolean;
  /** Its leave has ended, and it is out of the page. */
  onLeft?: () => void;
  /** @default 'div' */
  as?: 'div' | 'li';
  className?: string;
  children: ReactNode;
}

/**
 * Content that opens in the flow of the page: its row grows to the content's height while the content fades in and
 * drops from the crease, and the reverse as it closes. Closed, it is not in the page. While it leaves it is
 * inert and shows what it last held, so a caller may clear the content in the same update. Opened again meanwhile, it
 * turns round from where it is. Open from the start, it does not move, unless `appear`.
 *
 * It clips only while it moves, so a focus ring or a menu inside is whole at rest. A field inside that takes focus as
 * the row opens is brought into view once the row has its height.
 */
export function Fold({ open, appear = false, onLeft, as: Tag = 'div', className = '', children }: FoldProps): ReactNode {
  const rootRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(open, contentRef);
  const held = useHeld(open ? children : null);

  // It arrives from the shut state: rendered shut, then open before the paint, and the CSS transition does the rest.
  const [shut, setShut] = useState(open && appear && canAnimate());
  // How many times it has moved. 0 for one that was there from the start.
  const [moves, setMoves] = useState(open && appear ? 1 : 0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setMoves(moves + 1);
    // `leaving` is still the last commit's here: one that is on its way out goes back from where it is.
    setShut(open && !leaving && canAnimate());
  }

  useLayoutEffect(() => {
    if (!shut || !contentRef.current) return;
    // Reading a style makes the shut state the one the transition starts from.
    void getComputedStyle(contentRef.current).opacity;
    setShut(false);
  }, [shut]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const content = contentRef.current;
    if (!moves || shut || !root || !content) return undefined;
    let current = true;
    root.setAttribute('data-folding', '');
    void settled(content).then(() => {
      if (!current) return;
      root.removeAttribute('data-folding');
      // The browser scrolled to a field that had no height yet.
      if (content.contains(document.activeElement)) document.activeElement?.scrollIntoView?.({ block: 'nearest' });
    });
    return () => {
      current = false;
      root.removeAttribute('data-folding');
    };
  }, [moves, shut]);

  const left = useEffectEvent(() => onLeft?.());
  const wasMounted = useRef(mounted);
  useLayoutEffect(() => {
    if (wasMounted.current && !mounted) left();
    wasMounted.current = mounted;
  }, [mounted]);

  if (!mounted) return null;
  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        rootRef.current = el;
      }}
      className={['gt-fold', shut || leaving ? 'gt-fold--shut' : '', className].filter(Boolean).join(' ')}
    >
      <div ref={contentRef} className="gt-fold__content">{open ? children : held}</div>
    </Tag>
  );
}

export interface FoldListProps<T> {
  items: readonly T[];
  itemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  /** A new value swaps the whole list at once: another class, a sort, a filter, a page. */
  resetKey?: string;
  /** Shows in the list's place while it has no items, once the last one has folded. */
  empty?: ReactNode;
  /** @default 'ul' */
  as?: 'ul' | 'ol' | 'div';
  className?: string;
  itemClassName?: string;
  /** The id of the heading that names the list. */
  'aria-labelledby'?: string;
}

interface Row {
  key: string;
  open: boolean;
  /** It joined a list that was already there. */
  added: boolean;
}

/** How many rows can come or go at once and still fold: past it nobody follows them, and they would only cost frames. */
const MOST = 20;

/** The new rows, with the ones that left still in their places: after the row each one followed. */
function merge(rows: readonly Row[], keys: readonly string[]): Row[] {
  const before = new Set(rows.map((row) => row.key));
  const now = new Set(keys);
  const changes = keys.filter((key) => !before.has(key)).length + rows.filter((row) => row.open && !now.has(row.key)).length;
  if (changes > MOST) return keys.map((key) => ({ key, open: true, added: false }));
  const left = new Map<string | null, Row[]>();
  let after: string | null = null;
  for (const row of rows) {
    if (now.has(row.key)) after = row.key;
    else left.set(after, [...(left.get(after) ?? []), { ...row, open: false }]);
  }
  return [
    ...(left.get(null) ?? []),
    ...keys.flatMap((key) => [{ key, open: true, added: !before.has(key) }, ...(left.get(key) ?? [])]),
  ];
}

/**
 * A list whose items fold in and out as `items` changes. A removed item stays in its place, inert, until it has
 * folded; one that comes back meanwhile turns round. The items it starts with, and those of a new `resetKey`, are
 * there at once, and so is a change of more than 20 items. Render it once its data is there, so that the first load is not an arrival of every row.
 */
export function FoldList<T>({
  items, itemKey, renderItem, resetKey, empty, as: Tag = 'ul', className, itemClassName, 'aria-labelledby': labelledBy,
}: FoldListProps<T>): ReactNode {
  const keys = items.map(itemKey);
  const [list, setList] = useState(() => ({
    resetKey, keys, rows: keys.map((key): Row => ({ key, open: true, added: false })), changed: false,
  }));
  if (resetKey !== list.resetKey) {
    setList({ resetKey, keys, rows: keys.map((key) => ({ key, open: true, added: false })), changed: false });
  } else if (keys.length !== list.keys.length || keys.some((key, i) => key !== list.keys[i])) {
    setList({ resetKey, keys, rows: merge(list.rows, keys), changed: true });
  }

  if (list.rows.length === 0) return empty ? <Fold open appear={list.changed}>{empty}</Fold> : null;
  const byKey = new Map(items.map((item, i) => [keys[i], item]));
  const drop = (key: string) => setList((now) => ({ ...now, rows: now.rows.filter((row) => row.open || row.key !== key) }));
  return (
    <Tag className={className} aria-labelledby={labelledBy}>
      {list.rows.map((row) => (
        <Fold
          key={row.key}
          as={Tag === 'div' ? 'div' : 'li'}
          className={itemClassName}
          open={row.open}
          appear={row.added}
          onLeft={() => drop(row.key)}
        >
          {/* A row that is leaving holds its own last content. */}
          {row.open && byKey.has(row.key) ? renderItem(byKey.get(row.key) as T) : null}
        </Fold>
      ))}
    </Tag>
  );
}
