import * as React from 'react';

/** A box in the window's coordinates, as getBoundingClientRect gives one, with an optional corner radius. */
export interface SpotlightBox { left: number; top: number; width: number; height: number; radius?: number }

export interface SpotlightProps {
  /**
   * The control: a CSS selector inside the scene, or a function that is given the scene's element and returns a box,
   * for something with no element of its own (a slider's thumb).
   */
  target: string | ((world: HTMLElement) => SpotlightBox | null);
  /** One or two words: what the hand does. "Press", "Type here", "Drag". Left out, only the ring shows. */
  tag?: string;
  /**
   * Where the tag stands. 'auto' is above the ring, or below it when there is no room. 'beside' is to its right, where a
   * tag covers least, and falls back to 'auto' when the stage is too narrow for it. @default 'auto'
   */
  side?: 'auto' | 'beside' | 'top' | 'bottom';
  /** Which end of the ring the tag lines up with, above or below it. @default 'start' */
  align?: 'start' | 'end';
  /** Already there: it does not arrive. For a gallery, or a picture that is not a step. @default false */
  still?: boolean;
}

/** The mark on the one control a scene is about. */
export function Spotlight(props: SpotlightProps): React.JSX.Element;
