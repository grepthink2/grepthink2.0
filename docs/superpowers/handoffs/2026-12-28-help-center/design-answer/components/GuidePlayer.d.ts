import * as React from 'react';
import type { SceneProps } from './Scene';

export interface GuideStep {
  /** One sentence of at most 14 words, with **bold** round the name of a control. */
  text: string;
  /** The id of its scene. */
  scene: string;
  /** Who a conditional step is for: "Scrum masters only". It stays in everyone's count. */
  only?: string;
}

export interface Guide {
  id: string;
  title: string;
  outcome: string;
  icon: string;
  /** What "Take me there" opens, and the name of that place. */
  open: ({ to: string } | { dialog: string }) & { label: string };
  /** Two to four. */
  steps: GuideStep[];
}

/** A scene as the set exports it. `draw` gives the contents; the rest is Scene's props. */
export interface DrawnScene {
  place: string;
  spotlight: NonNullable<SceneProps['spotlight']>;
  anchor?: SceneProps['anchor'];
  draw: () => React.ReactNode;
}

export interface GuidePlayerProps {
  guide: Guide;
  /** The step on show, from 0. @default 0 */
  step?: number;
  onStep: (step: number) => void;
  /** Done, the ×, Esc and the scrim. */
  onClose: () => void;
  /** "Take me there": close the player, then open the guide's page or dialog. */
  onGo: () => void;
  scenes: Record<string, DrawnScene>;
  /** @default true */
  open?: boolean;
  /** Nothing arrives (galleries). @default false */
  still?: boolean;
  /** As the Drawer's: false draws it in place. @default true */
  portal?: boolean;
}

/** An opened guide, one step at a time. */
export function GuidePlayer(props: GuidePlayerProps): React.JSX.Element;
/** A step's sentence, with its controls' names in <strong>. */
export function StepText(props: { text: string }): React.JSX.Element;
