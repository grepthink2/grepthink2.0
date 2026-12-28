import type { SpotlightBox, SpotlightProps } from '@components/Spotlight/Spotlight';

/** Nothing in a scene answers, and React wants a handler on a controlled field. */
export const noop = () => {};

/** What every Modal in a scene takes: open, and drawn in the picture instead of over the page. */
export const dialog = { open: true, portal: false, onClose: noop } as const;

/** The control a scene is about: each scene puts `data-spot` on one element. */
export const SPOT = '[data-spot]';

const THUMB = 20; // the kit Slider's thumb, px

/** The thumb of the kit Slider inside `selector`, for a spotlight. It has no element of its own, so its box is worked out. */
export const thumbOf = (selector: string): SpotlightProps['target'] => (world): SpotlightBox | null => {
  const input = world.querySelector<HTMLInputElement>(`${selector} input[type="range"]`);
  if (!input) return null;
  const { left, top, width, height } = input.getBoundingClientRect();
  const part = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
  return { left: left + part * (width - THUMB), top: top + height / 2 - THUMB / 2, width: THUMB, height: THUMB, radius: THUMB / 2 };
};
