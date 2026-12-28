import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePresence } from '@/components/hooks/usePresence';
import './StatTooltip.scss';

interface StatTooltipProps {
  /** What the bubble shows: a line of text, or a small block such as a set of chips. */
  label: React.ReactNode;
  children: React.ReactNode;
  underline?: boolean;
  /**
   * Whether the trigger joins the tab order, so a keyboard can open the bubble. Pass false when it sits
   * inside another control (a row that is itself a button), where a second tab stop is not allowed: the
   * label's text then joins that control's name instead.
   */
  focusable?: boolean;
  /** Makes the trigger a button of this name, for a figure that means little when read alone ("2"). */
  buttonLabel?: string;
}

/** The gap between the trigger and the bubble, and the least the bubble keeps from the window's edges. */
const GAP = 8;
const EDGE = 8;
/** The least the arrow keeps from the bubble's sides, clear of its rounded corners. */
const ARROW_INSET = 12;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/**
 * Puts the bubble over the trigger's middle, or under it when it doesn't fit there and there is more
 * room below, and moves it to stay inside the window on every side. The arrow stays with the trigger.
 * Answers whether any of the trigger is still in the window.
 */
function placeBubble(trigger: HTMLElement, bubble: HTMLElement): boolean {
  const box = trigger.getBoundingClientRect();
  const windowWidth = document.documentElement.clientWidth;
  const windowHeight = window.innerHeight;
  const { offsetWidth: width, offsetHeight: height } = bubble;
  const over = box.top - GAP - height;
  const under = box.bottom + GAP;
  const below = over < EDGE && windowHeight - box.bottom > box.top;
  const center = box.left + box.width / 2;
  const left = clamp(center - width / 2, EDGE, Math.max(EDGE, windowWidth - EDGE - width));
  const top = clamp(below ? under : over, EDGE, Math.max(EDGE, windowHeight - EDGE - height));
  bubble.style.left = `${left}px`;
  bubble.style.top = `${top}px`;
  bubble.style.setProperty('--stat-tooltip-arrow', `${clamp(center - left, ARROW_INSET, width - ARROW_INSET)}px`);
  bubble.dataset.side = below ? 'bottom' : 'top';
  return box.bottom > 0 && box.top < windowHeight && box.right > 0 && box.left < windowWidth;
}

/**
 * A small tooltip on a figure or a word, rendered in a portal so no scroll container or `overflow`
 * ancestor clips it.
 *
 * It opens while a mouse is over the trigger, on keyboard focus, and on a tap, and a second tap, a press
 * elsewhere, Esc or leaving closes it. Esc is taken ahead of every other listener, so a dialog around
 * it stays open. It follows the trigger while the page scrolls. It fades in and out, as the kit's Tooltip does.
 */
const StatTooltip: React.FC<StatTooltipProps> = ({ label, children, underline = false, focusable = true, buttonLabel }) => {
  const [visible, setVisible] = useState(false);
  const triggerRef = useRef<HTMLElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(visible, bubbleRef);
  /** For the click a tap ends in: whether the bubble was open when the finger came down. Null for a mouse or a key. */
  const openAtTouch = useRef<boolean | null>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!visible) return undefined;
    const trigger = triggerRef.current;
    const bubble = bubbleRef.current;
    if (!trigger || !bubble) return undefined;
    placeBubble(trigger, bubble);
    const follow = () => {
      if (!placeBubble(trigger, bubble)) setVisible(false);
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [visible, label]);

  useEffect(() => {
    if (!visible) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.stopPropagation();
      setVisible(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!triggerRef.current?.contains(e.target as Node)) setVisible(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [visible]);

  const isButton = buttonLabel !== undefined;
  const handlers: React.HTMLAttributes<HTMLElement> = {
    onPointerEnter: (e) => {
      if (e.pointerType !== 'touch') setVisible(true);
    },
    onPointerLeave: (e) => {
      // The keyboard's bubble stays when a mouse only passes over it.
      if (e.pointerType !== 'touch' && !triggerRef.current?.matches(':focus-visible')) setVisible(false);
    },
    onPointerDown: (e) => {
      openAtTouch.current = e.pointerType === 'touch' ? visible : null;
    },
    onClick: () => {
      setVisible(openAtTouch.current === null || !openAtTouch.current);
      openAtTouch.current = null;
    },
    onFocus: (e) => {
      // Not the focus a click leaves behind, which comes back each time the window does.
      if (e.currentTarget.matches(':focus-visible')) setVisible(true);
    },
    onBlur: () => setVisible(false),
  };
  const className = [
    'stat-tooltip__trigger',
    underline ? 'stat-tooltip__trigger--underline' : '',
    isButton ? 'stat-tooltip__trigger--button' : '',
  ].filter(Boolean).join(' ');
  const describedBy = visible && (isButton || focusable) ? id : undefined;

  const bubble = mounted && createPortal(
    <div ref={bubbleRef} className={`stat-tooltip${leaving ? ' stat-tooltip--leaving' : ''}`} role="tooltip" id={id}>
      {label}
    </div>,
    document.body,
  );

  if (isButton) {
    return (
      <>
        <button
          {...handlers}
          ref={triggerRef as React.RefObject<HTMLButtonElement>}
          type="button"
          className={className}
          aria-label={buttonLabel}
          aria-describedby={describedBy}
        >
          {children}
        </button>
        {bubble}
      </>
    );
  }
  return (
    <>
      <span
        {...handlers}
        ref={triggerRef}
        className={className}
        tabIndex={focusable ? 0 : undefined}
        aria-describedby={describedBy}
      >
        {children}
        {!focusable && <span className="gt-visually-hidden"> {label}</span>}
      </span>
      {bubble}
    </>
  );
};

export default StatTooltip;
