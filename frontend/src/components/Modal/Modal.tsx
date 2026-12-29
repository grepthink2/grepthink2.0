import { useId, useImperativeHandle, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode, type Ref, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, X } from 'lucide-react';
import { IconButton } from '@/components/IconButton/IconButton';
import { useGlideHeight } from '@/components/hooks/useGlideHeight';
import { useTurn, type Turn } from '@/components/hooks/useTurn';
import { canTakeFocus, focusInside, useDialog } from './useDialog';
import './Modal.scss';

export interface ModalProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'role' | 'children' | 'tabIndex'> {
  /** @default false */
  open?: boolean;
  /** Esc, the scrim and the × call it, for the topmost dialog only. */
  onClose?: () => void;
  /** The visible heading, which names the dialog. Never the HTML `title` attribute. */
  title?: ReactNode;
  /** The second line, which describes the dialog. */
  subtitle?: ReactNode;
  children?: ReactNode;
  /** The pinned action row, right-aligned: outline Cancel, then the primary action. */
  footer?: ReactNode;
  /** The form header's slot under the title: a tab strip (Edit Project). */
  tabs?: ReactNode;
  /** sm 400 (confirms, messages) · md 560 (forms) · lg 760 (Edit Project). @default 'md' */
  size?: 'sm' | 'md' | 'lg';
  /** Legacy max-width override, in px. */
  width?: number;
  /** 'form': title left at 18/600, tabs below, footer over a hairline. 'message': a centred 28px title. @default 'form' */
  variant?: 'form' | 'message';
  /**
   * 'dark' is the landing page's look (the What's new modal): the scrim, the sheet, the head, the × and the kit
   * pieces a body holds take the --gt-dark-* ramp. The app stays 'light'. @default 'light'
   */
  tone?: 'light' | 'dark';
  /** Holds the dialog open while it saves: the × is disabled, and Esc and the scrim do nothing. @default false */
  closeDisabled?: boolean;
  /** Names the content (the tab, the step): when it changes, the sheet glides to its new height. */
  glideKey?: string;
  /**
   * For a dialog that moves on to a view of its own, named by `glideKey`: 'next' on the way there, 'back' on the way
   * back. The new title and body settle from that side, and focus goes into the view, or back to the button that opened
   * it. Leave it out for tabs, and for content that has loaded.
   */
  turn?: Turn;
  /** Shows a back arrow left of the title: for a view of this dialog, or a dialog opened from another one. */
  onBack?: () => void;
  /** The arrow's name, which says where it goes: "Back to Settings". @default 'Back' */
  backLabel?: string;
  /** Takes focus on open (otherwise `[data-autofocus]`, then the first field, then the sheet). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** @default false */
  hideClose?: boolean;
  /** 'alertdialog' for confirmations (ConfirmDialog sets it). @default 'dialog' */
  role?: 'dialog' | 'alertdialog';
  /** false renders it in place instead of in `<body>` (galleries, harness pages). @default true */
  portal?: boolean;
  /** The dialog's name when it has no `title`. */
  ariaLabel?: string;
  /**
   * Makes the body a focusable scroll region named by this label (`role="region"`, `tabIndex={0}`), for a
   * dialog whose content is read rather than filled in: with focus there, the arrow keys, Page Up/Down and
   * Space scroll it, and Tab reaches it. Pair it with `initialFocusRef` on `bodyRef` to start there.
   */
  bodyLabel?: string;
  /** Reaches the body (`.gt-modal__body`) while it is mounted. */
  bodyRef?: Ref<HTMLDivElement>;
  /**
   * Set by the dialog itself: `aria-modal` always, `aria-labelledby` from `title` and `aria-label` from
   * `ariaLabel`. JSX takes any hyphenated prop a type leaves out, so they are declared `never`.
   */
  'aria-modal'?: never;
  'aria-labelledby'?: never;
  'aria-label'?: never;
  /** Reaches the sheet while it is mounted. */
  ref?: Ref<HTMLDivElement>;
}

const headLines = (sheet: HTMLElement | null) =>
  Array.from(sheet?.querySelectorAll('.gt-modal__title, .gt-modal__subtitle') ?? []);

/**
 * The one dialog shell, ported from design/components/feedback/Modal.jsx: a sheet with
 * `role="dialog"` (or `alertdialog`) and `aria-modal`, labelled by its title and described by its
 * subtitle, over a blurred scrim, portaled to `<body>` at `--gt-z-modal`. The form header (the
 * default) puts the title left with optional tabs under it; the message header centres a 28px
 * title. The header and footer stay pinned while the body scrolls, up to 88vh. Sizes sm 400, md 560,
 * lg 760; `width` overrides the max width. Its behaviour is useDialog's: the dialog stack, focus moved
 * in, trapped and given back, Esc and the scrim for the topmost dialog only, and the scroll lock. The sheet
 * settles in from below and goes back the same way while the scrim fades (only fades under reduced motion). The × is IconButton md, "Close", disabled with
 * `closeDisabled`. A dialog that moves on to a view of its own names it with `glideKey` and says which way with `turn`:
 * the sheet stays, and the new title and body settle from that side (useTurn). `onBack` puts an arrow left of the
 * title, held with the ×. `tone="dark"` is the landing page's look (the What's new modal); the app stays light.
 *
 * A caller's `aria-describedby` follows the subtitle in the description. Native props and `ref` reach
 * the sheet. Codebase-side: `ariaLabel` names a dialog with no title (as Drawer's does), and `bodyLabel`
 * (with `bodyRef`) makes the body a named, focusable scroll region with an inset focus ring, so a keyboard
 * user can scroll a long read (the What's new feed).
 */
export function Modal({
  open = false, onClose, title, subtitle, children, footer, tabs, size = 'md', width, variant = 'form', tone = 'light',
  closeDisabled = false, glideKey, turn, onBack, backLabel = 'Back', initialFocusRef, hideClose = false, role = 'dialog', portal = true, ariaLabel, bodyLabel, bodyRef,
  className = '', style, 'aria-describedby': describedBy, ref, ...rest
}: ModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const { mounted, closing, onScrimDown } = useDialog({
    open, onClose, closeDisabled, initialFocusRef, sheetRef, inPlace: !portal,
  });
  useGlideHeight(sheetRef, glideKey);
  // A line of the head that says the same in both views stays where it is.
  const headTexts = useRef<(string | null)[]>([]);
  useTurn(sheetRef, {
    view: glideKey,
    turn,
    open,
    parts: () => [
      ...headLines(sheetRef.current).filter((line) => !headTexts.current.includes(line.textContent)),
      sheetRef.current?.querySelector('.gt-modal__body'),
    ],
    focus: (way, { opener }) => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      if (way === 'back' && opener instanceof HTMLElement && sheet.contains(opener) && canTakeFocus(opener)) opener.focus();
      // On the way there, and when the opener has gone or is off now (a list that has filled up).
      if (way === 'next' || document.activeElement !== opener) focusInside(sheet, null);
    },
  });
  // After the turn above, on every commit: what the head said is what it is compared with next time.
  useLayoutEffect(() => {
    headTexts.current = headLines(sheetRef.current).map((line) => line.textContent);
  });
  // A view of its own starts at its top, from its first frame.
  useLayoutEffect(() => {
    const body = sheetRef.current?.querySelector('.gt-modal__body');
    if (body && turn === 'next') body.scrollTop = 0;
  }, [glideKey, turn]);
  // The caller's ref follows the sheet, which mounts and unmounts with the dialog: set on every commit.
  useImperativeHandle(ref, () => sheetRef.current as HTMLDivElement);
  if (!mounted) return null;

  const titleId = `${id}-title`;
  const subtitleId = `${id}-subtitle`;
  const description = [subtitle ? subtitleId : '', describedBy ?? ''].filter(Boolean).join(' ');
  const dialog = (
    <div
      className={[
        'gt-modal-backdrop',
        closing ? 'gt-modal-backdrop--closing' : '',
        portal ? '' : 'gt-modal-backdrop--inline',
        tone === 'dark' ? 'gt-modal-backdrop--dark' : '',
      ].filter(Boolean).join(' ')}
      onMouseDown={onScrimDown}
    >
      <div
        {...rest}
        ref={sheetRef}
        className={['gt-modal', `gt-modal--${size}`, `gt-modal--${variant}`, tone === 'dark' ? 'gt-modal--dark' : '', className].filter(Boolean).join(' ')}
        role={role}
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        aria-describedby={description || undefined}
        tabIndex={-1}
        style={width ? { ...style, maxWidth: width } : style}
      >
        <div className={onBack ? 'gt-modal__head gt-modal__head--back' : 'gt-modal__head'}>
          {onBack && (
            <IconButton className="gt-modal__back" ariaLabel={backLabel} tooltip={false} onClick={() => onBack()} disabled={closeDisabled}>
              <ArrowLeft size={18} aria-hidden="true" />
            </IconButton>
          )}
          {title && <h2 className="gt-modal__title" id={titleId}>{title}</h2>}
          {subtitle && <p className="gt-modal__subtitle" id={subtitleId}>{subtitle}</p>}
          {!hideClose && (
            <IconButton className="gt-modal__close" ariaLabel="Close" tooltip={false} onClick={() => onClose?.()} disabled={closeDisabled}>
              <X size={18} aria-hidden="true" />
            </IconButton>
          )}
          {tabs && <div className="gt-modal__tabs">{tabs}</div>}
        </div>
        <div
          ref={bodyRef}
          className="gt-modal__body"
          role={bodyLabel ? 'region' : undefined}
          aria-label={bodyLabel}
          tabIndex={bodyLabel ? 0 : undefined}
        >
          {children}
        </div>
        {footer && <div className="gt-modal__footer">{footer}</div>}
      </div>
    </div>
  );
  return portal ? createPortal(dialog, document.body) : dialog;
}
