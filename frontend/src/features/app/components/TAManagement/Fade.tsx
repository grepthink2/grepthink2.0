import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useHeld, usePresence } from '@/components/hooks/usePresence';
import './Fade.scss';

interface FadeProps {
  open: boolean;
  /** Fades in on its first render too: a chip just added to its row. */
  appear?: boolean;
  /** It has faded out, and is out of the page. */
  onLeft?: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * A chip, or a control in a row of controls, that fades in and out while its neighbours move at once. It shows what it
 * last held as it leaves, inert. There from the start, it does not fade.
 */
export function Fade({ open, appear = false, onLeft, className = '', children }: FadeProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const { mounted, leaving, opened } = usePresence(open, ref);
  const held = useHeld(open ? children : null);
  const left = useEffectEvent(() => onLeft?.());
  const wasMounted = useRef(mounted);
  useLayoutEffect(() => {
    if (wasMounted.current && !mounted) left();
    wasMounted.current = mounted;
  }, [mounted]);
  if (!mounted) return null;
  const move = leaving ? 'ta-fade--out' : appear || opened ? 'ta-fade--in' : '';
  return <span ref={ref} className={['ta-fade', move, className].filter(Boolean).join(' ')}>{open ? children : held}</span>;
}

interface Row {
  key: string;
  open: boolean;
  added: boolean;
}

/** A row of chips that fade as they join and leave it. One that leaves keeps its place until it has gone. */
export function FadeList<T>({ items, itemKey, renderItem, empty }: {
  items: readonly T[];
  itemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  /** Shows once the last chip has gone. */
  empty?: ReactNode;
}) {
  const keys = items.map(itemKey);
  const [list, setList] = useState(() => ({ keys, rows: keys.map((key): Row => ({ key, open: true, added: false })) }));
  if (keys.length !== list.keys.length || keys.some((key, i) => key !== list.keys[i])) {
    const before = new Set(list.rows.map((row) => row.key));
    const rows = keys.map((key): Row => ({ key, open: true, added: !before.has(key) }));
    list.rows.forEach((row, i) => {
      if (!keys.includes(row.key)) rows.splice(i, 0, { ...row, open: false });
    });
    setList({ keys, rows });
  }
  if (list.rows.length === 0) return empty;
  const byKey = new Map(items.map((item, i) => [keys[i], item]));
  const drop = (key: string) =>
    setList((now) => ({ ...now, rows: now.rows.filter((row) => row.open || row.key !== key) }));
  return list.rows.map(({ key, open, added }) => (
    <Fade key={key} open={open} appear={added} onLeft={() => drop(key)}>
      {open && byKey.has(key) ? renderItem(byKey.get(key) as T) : null}
    </Fade>
  ));
}
