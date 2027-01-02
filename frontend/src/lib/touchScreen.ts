import { mediaMatches } from './useMediaQuery';

/**
 * Whether the device is mainly used by touch, where focus in a text field brings up the on-screen keyboard.
 * Read it at the moment focus moves. False where `matchMedia` is missing.
 */
export const touchScreen = (): boolean => mediaMatches('(pointer: coarse)') ?? false;

/**
 * A ref for what takes focus in place of a text field on a touch screen, once, as it mounts: a panel or a group with
 * `tabIndex={-1}`, whose field has `autoFocus={!touchScreen()}`.
 */
export const focusOnTouch = (el: HTMLElement | null): void => {
  if (el && touchScreen()) el.focus({ preventScroll: true });
};
