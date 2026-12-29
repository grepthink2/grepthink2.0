import { Fragment, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { useGlideHeight } from '@/components/hooks/useGlideHeight';
import { usePresence } from '@/components/hooks/usePresence';
import './Popover.scss';

export interface PopoverProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  open?: boolean;
  onClose?: () => void;
  /** The control the surface hangs off; rendered whether or not it is open. */
  anchor?: ReactNode;
  placement?: 'bottom' | 'top';
  align?: 'start' | 'end';
  size?: 'sm' | 'md';
  /** false for a Menu, which brings its own padding. */
  padded?: boolean;
  /** Names the content (a step, a tab): when it changes, the panel glides to its new height. */
  glideKey?: string;
  children?: ReactNode;
}

/**
 * Anchored floating surface, ported from design/components/feedback/Popover.jsx: the
 * primitive Menu and MentionListbox compose on. Positions above or below its anchor with
 * a 6px offset, closes on Esc or an outside click, and never traps focus.
 *
 * One addition: an open popover takes Esc in the capture phase and stops it there, so a
 * popover inside a modal closes on its own instead of taking the modal down with it
 * (both listen on `document`, and the modal registered first).
 *
 * It settles in from its anchor's side and goes back the same way. While it leaves, the panel is still in
 * the page but inert, and an Esc or a press is no longer the popover's.
 */
export function Popover({
  open = false,
  onClose,
  anchor = null,
  placement = 'bottom',
  align = 'start',
  size = 'md',
  padded = true,
  glideKey,
  className = '',
  children,
  ...rest
}: PopoverProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(open, panelRef);
  useGlideHeight(panelRef, glideKey);
  // Each opening has content of its own, one that opens again as the last one leaves too: what a Menu
  // does as it mounts (focus on its first item) happens every time.
  const [wasOpen, setWasOpen] = useState(open);
  const [opening, setOpening] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening((n) => n + 1);
  }

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      // An Esc that ends an IME composition is the field's, as in useDialog.
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;
      e.stopPropagation();
      onClose?.();
    };
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose?.();
    };
    document.addEventListener('keydown', key, true);
    document.addEventListener('mousedown', down);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('mousedown', down);
    };
  }, [open, onClose]);

  return (
    <span className="gt-popover-anchor" ref={ref}>
      {anchor}
      {mounted && (
        <div
          ref={panelRef}
          className={[
            'gt-popover',
            `gt-popover--${placement}`,
            `gt-popover--${align}`,
            size === 'sm' ? 'gt-popover--sm' : '',
            padded ? '' : 'gt-popover--flush',
            leaving ? 'gt-popover--leaving' : '',
            className,
          ].filter(Boolean).join(' ')}
          {...rest}
        >
          <Fragment key={opening}>{children}</Fragment>
        </div>
      )}
    </span>
  );
}
