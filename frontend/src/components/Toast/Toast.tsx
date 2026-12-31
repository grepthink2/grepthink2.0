import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Info, X, XCircle } from 'lucide-react';
import { DrawnCheck } from '@/components/SwapLabel/SwapLabel';
import { usePresence } from '@/components/hooks/usePresence';
import { useReorder } from '@/components/hooks/useReorder';
import './Toast.scss';

export type ToastVariant = 'success' | 'error' | 'info' | 'neutral';

export interface ToastProps {
  variant?: ToastVariant;
  message: string;
  /** Text-style action, e.g. "Retry". */
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  /** ms; 0 = sticky. Defaults: 5s, errors 8s, error+action sticky. */
  duration?: number;
}

export interface ToastItem extends Omit<ToastProps, 'onDismiss'> {
  id: string | number;
}

const ICONS = { success: DrawnCheck, error: XCircle, info: Info } as const;

// public/gt2bulb.svg, the tab's icon, with its path data rounded to whole units and cropped to the bulb: its outline,
// the lines on its base, and its glass.
const VIEW = '124 18 700 1049';
const SHELL =
  'M497 1066c-50 5-86-8-114-48-4-6-9-9-16-10-16-4-29-15-33-32-2-13-2-25 4-36-8-16-8-34 2-49-12-23-6-37-9-59-6-9-14-15-19-24-22-43-10-88-50-133l-50-57c-63-72-96-162-88-257 7-77 37-148 87-205 63-72 160-119 256-120l22 0c87 0 173 38 236 98 50 48 83 110 99 178 19 84 7 171-36 245-15 27-34 50-54 73l-26 29c-15 16-29 34-37 55-6 15-9 31-11 47-3 14-6 26-11 40-5 12-17 21-23 32-2 13 0 27-7 39 8 15 8 30 2 43-2 4-1 7 0 11 8 18 4 39-9 52-5 6-13 8-18 12-23 37-49 71-97 76z';
const THREAD =
  'M477 860l-91 10c-4 0-10-1-12-4-2-6-1-12 0-19l208 2c-36 7-69 8-105 11zM539 996c-24 28-42 33-78 28-12-3-24-7-32-18l98-10c4-1 8-2 12 0zM513 907l-132 12c-2 0-4 0-5-1-1-1 0-3 0-5 0-2 3-2 5-2l79-8 105-10c6 0 12-3 18 0 2 1-1 7-4 7l-66 7zM464 961l-83 7c-3 1-5-1-5-4-1-2 2-3 4-4l78-7 123-12c2 0 2 5 1 6s-2 3-4 3l-42 4-72 7z';
const GLASS =
  'M522 470c-4-10-10-16-18-21-13-8-29-8-43-1-40 20-26 79-4 110-9 6-19 9-30 9-9-28-16-67-46-79-23-10-48 5-54 29-3 12-2 25 5 37 13 24 38 40 66 45 3 0 4 4 5 7 12 66 19 132 24 200l-53-1c-20 0-30-26-33-42-4-18-6-34-11-51-8-28-23-51-42-72l-49-56c-5-5-8-10-12-16-40-51-61-114-62-179 0-26 4-51 11-76 14-55 42-106 83-146 64-61 151-94 240-88 81 5 158 43 212 103 46 50 72 114 78 182 7 67-11 132-47 188-15 22-32 41-50 61-28 30-59 66-68 108l-9 46c-4 16-14 39-34 39l-45 0c3-56 7-110 17-165l9-42c27-4 55-20 68-44 8-15 9-34 1-49-5-11-17-19-28-20-15-3-29 3-39 13-16 18-22 44-29 68-11 0-21-3-30-9 16-27 28-57 17-88zM503 805l-44 1c-2-36-5-70-9-105-4-34-9-67-16-101 18-3 33-9 47-19 15 11 30 17 48 19-16 68-21 134-26 205zM482 475c22 2 9 48-2 58-8-13-17-41-9-53 3-4 7-6 11-5zM602 519c13 16-14 40-31 44 3-15 7-27 15-39 3-5 11-10 16-5zM391 563c-17-5-43-27-30-43 4-6 12-1 15 4 8 11 12 24 15 39z';

/**
 * A toast's time, shown: the GrepThink bulb is lit as the toast arrives and glows out over `ms`. It is decoration, hidden
 * from assistive tech; the toast keeps the time itself. The light is a layer of its own over the unlit bulb, so that only
 * an opacity moves.
 */
function Bulb({ ms }: { ms: number }) {
  return (
    <span className="gt-toast__bulb" style={{ '--gt-toast-time': `${ms}ms` } as CSSProperties} aria-hidden="true">
      <svg viewBox={VIEW}>
        <path className="gt-toast__bulb-shell" d={SHELL} />
        <path className="gt-toast__bulb-thread" d={THREAD} />
        <path className="gt-toast__bulb-glass" d={GLASS} />
      </svg>
      <span className="gt-toast__light">
        <svg viewBox={VIEW}>
          <path d={GLASS} />
        </svg>
      </span>
    </span>
  );
}

/**
 * Single toast — accent bar, icon (a success draws its check once), message, optional action, dismiss. It settles in
 * from the bottom edge and goes back the same way, inert, and `onDismiss` runs once that has ended. One that goes by
 * itself shows its time: a lit bulb that glows out (Bulb).
 */
export function Toast({ variant = 'info', message, actionLabel, onAction, onDismiss, duration }: ToastProps) {
  const v = variant === 'neutral' ? 'info' : variant;
  const Icon = ICONS[v];
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  const { mounted } = usePresence(open, ref);

  // The latest onDismiss, whichever render began the countdown: a parent passes a new one every time.
  const gone = useEffectEvent(() => onDismiss?.());
  // It is still there then, at its full height and out of sight, for the parent to take out: a stack glides the
  // toasts above from the places they had with it.
  useLayoutEffect(() => {
    if (mounted) return;
    ref.current?.setAttribute('inert', '');
    gone();
  }, [mounted]);

  // How long it stays; 0 is until it is dismissed. An error you can act on waits for the user; everything else fades out.
  const ms = !onDismiss ? 0 : duration ?? (v === 'error' ? (actionLabel ? 0 : 8000) : 5000);
  useEffect(() => {
    if (!ms) return;
    const id = window.setTimeout(() => setOpen(false), ms);
    return () => window.clearTimeout(id);
  }, [ms]);

  return (
    <div
      ref={ref}
      className={`gt-toast gt-toast--${v}${open ? '' : ' gt-toast--leaving'}`}
      role={v === 'error' ? 'alert' : 'status'}
    >
      <span className="gt-toast__icon"><Icon size={16} aria-hidden="true" /></span>
      <p className="gt-toast__msg">{message}</p>
      {actionLabel && (
        <button type="button" className="gt-toast__action" onClick={onAction}>{actionLabel}</button>
      )}
      {/* The key: a new time starts the light again, as it does the timer. */}
      {ms > 0 && <Bulb key={ms} ms={ms} />}
      {onDismiss && (
        <button type="button" className="gt-toast__dismiss" aria-label="Dismiss" onClick={() => setOpen(false)}>
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Fixed bottom-right container — newest first, at most three visible. It draws into `<body>`, so a page that moves as
 * it arrives does not carry it along. When one goes, the ones above it glide down.
 */
export function ToastStack({ toasts = [], onDismiss }: {
  toasts?: ToastItem[];
  onDismiss?: (id: string | number) => void;
}) {
  const shown = toasts.slice(0, 3);
  const ref = useRef<HTMLDivElement>(null);
  useReorder(ref, { order: shown.map((t) => t.id).join(' ') });
  if (shown.length === 0) return null;
  return createPortal(
    <div className="gt-toast-stack" ref={ref}>
      {shown.map((t) => (
        <div key={t.id} data-reorder-id={t.id}>
          <Toast {...t} onDismiss={onDismiss ? () => onDismiss(t.id) : undefined} />
        </div>
      ))}
    </div>,
    document.body,
  );
}
