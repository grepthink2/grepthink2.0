import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { canAnimate, settled } from './motion';

/**
 * Keeps a card in the page while it leaves. `mounted`: render it. `leaving`: put the leaving class on it.
 * `opened`: it opened after the first render, for parts that do not move when the page starts with them open.
 * While it leaves, the element is inert. Opened again meanwhile, it arrives again.
 *
 * The leave is over when the browser says the element's own animations are (`settled`), so no time is
 * written here. Where there are no animations (the unit tests), the card goes in the commit that closes it.
 */
export function usePresence(open: boolean, ref: RefObject<HTMLElement | null>): { mounted: boolean; leaving: boolean; opened: boolean } {
  // Set while rendering the change, not in an effect, so the class is there from the commit that closes.
  const [wasOpen, setWasOpen] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const [opened, setOpened] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    setLeaving(!open && canAnimate());
    if (open) setOpened(true);
  }

  useLayoutEffect(() => {
    if (!leaving) return undefined;
    const el = ref.current;
    let current = true;
    // An attribute set here, not a prop: React 18 does not know `inert`.
    el?.setAttribute('inert', '');
    void (el ? settled(el) : Promise.resolve()).then(() => {
      if (current) setLeaving(false);
    });
    return () => {
      current = false;
      el?.removeAttribute('inert');
    };
  }, [leaving, ref]);

  return { mounted: open || leaving, leaving, opened };
}

/** The last value that was not null or undefined: what a leaving card goes on showing. */
export function useHeld<T>(value: T | null | undefined): T | null | undefined {
  const last = useRef(value);
  useLayoutEffect(() => {
    if (value !== null && value !== undefined) last.current = value;
  }, [value]);
  // In a ref, not in state: a value built anew in every render would set the state for ever.
  // oxlint-disable-next-line react/refs -- only read once the value is gone, when it holds what the last commit showed
  return value ?? last.current;
}
