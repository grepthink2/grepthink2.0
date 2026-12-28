import * as React from 'react';
import type { SpotlightProps } from './Spotlight';

export interface SceneProps {
  /** The page or dialog the picture is of, as the interface names it: "Assignments". Shown under the picture. */
  place?: React.ReactNode;
  /** The mark on the one control. Left out only in a picture that is not a step. */
  spotlight?: SpotlightProps;
  /**
   * Which part of taller contents stays in the frame: the rest runs off the other side. 'top' for a dialog's head and
   * first fields, 'bottom' for its foot. @default 'center'
   */
  anchor?: 'top' | 'center' | 'bottom';
  /** Changes with the contents, so that a new scene in the same frame arrives. */
  sceneKey?: string;
  /** Which way the reader went: the contents settle from that side. Left out, they are there at once. */
  turn?: 'next' | 'back';
  /** No arrival at all, for the scene or its spotlight. @default false */
  still?: boolean;
  /** Kit components with invented data, at their real size. */
  children: React.ReactNode;
  className?: string;
}

/** A small, inert picture of one piece of the interface. */
export function Scene(props: SceneProps): React.JSX.Element;
