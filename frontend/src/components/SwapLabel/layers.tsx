import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { canAnimate } from '@/components/hooks/motion';
import { useHeld, usePresence } from '@/components/hooks/usePresence';
import './SwapLabel.scss';

interface LayerProps {
  as: 'span' | 'div';
  on: boolean;
  /** It replaced another: it fades in. */
  added: boolean;
  id?: string;
  onGone: () => void;
  children: ReactNode;
}

function Layer({ as: Tag, on, added, id, onGone, children }: LayerProps) {
  const ref = useRef<HTMLElement | null>(null);
  const { mounted, leaving } = usePresence(on, ref);
  const held = useHeld(on ? children : null);
  // Its arrival is over: a class that stayed would play it again each time the label is moved in the page.
  const [arrived, setArrived] = useState(false);
  const gone = useEffectEvent(onGone);
  useLayoutEffect(() => {
    if (!mounted) gone();
  }, [mounted]);
  if (!mounted) return null;
  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        ref.current = el;
      }}
      id={on ? id : undefined}
      aria-hidden={on ? undefined : true}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && on) setArrived(true);
      }}
      className={['gt-swap__layer', leaving ? 'gt-swap__layer--out' : added && !arrived ? 'gt-swap__layer--in' : ''].filter(Boolean).join(' ')}
    >
      {on ? children : held}
    </Tag>
  );
}

/**
 * What SwapLabel and a field's line are made of: the content named by `name`, and over it, until they have faded, the
 * ones it replaced. The parent is a grid (`gt-swap`), and every layer takes its one cell. `id` is only ever on the one
 * on show, and the others are hidden from assistive technology from the first frame.
 */
export function Layers({ name, as = 'span', id, children }: { name: string; as?: 'span' | 'div'; id?: string; children: ReactNode }) {
  const [shown, setShown] = useState<{ name: string; at: number; leaving: number[] }>({ name, at: 0, leaving: [] });
  if (name !== shown.name) {
    setShown({ name, at: shown.at + 1, leaving: canAnimate() ? [...shown.leaving, shown.at] : [] });
  }
  return [...shown.leaving, shown.at].map((at) => (
    <Layer
      key={at}
      as={as}
      on={at === shown.at}
      added={at > 0}
      id={id}
      onGone={() => setShown((now) => ({ ...now, leaving: now.leaving.filter((other) => other !== at) }))}
    >
      {at === shown.at ? children : null}
    </Layer>
  ));
}
