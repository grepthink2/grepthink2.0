import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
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

/**
 * Single toast — accent bar, icon (a success draws its check once), message, optional action, dismiss. It settles in
 * from the bottom edge and goes back the same way, inert, and `onDismiss` runs once that has ended.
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

  const dismissible = !!onDismiss;
  useEffect(() => {
    // An error you can act on waits for the user; everything else fades out.
    const ms = duration !== undefined ? duration : v === 'error' ? (actionLabel ? 0 : 8000) : 5000;
    if (!ms || !dismissible) return;
    const id = window.setTimeout(() => setOpen(false), ms);
    return () => window.clearTimeout(id);
  }, [duration, v, actionLabel, dismissible]);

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
