import type { ReactNode } from 'react';
import { Spotlight, type SpotlightProps } from '@/components/Spotlight/Spotlight';
import './Scene.scss';

export interface SceneProps {
  /** The page or dialog the picture is of, as the interface names it: "Assignments". Shown under the picture. */
  place?: ReactNode;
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
  children: ReactNode;
  className?: string;
}

// An attribute set here, not a prop: React 18 does not know `inert`.
const makeInert = (el: HTMLElement | null) => el?.setAttribute('inert', '');

/**
 * A small, inert picture of one piece of the interface, built from the kit at its real size, with the one control a
 * step is about marked.
 *
 * It reads as a picture for four reasons: it stands on a sunken stage inside a hairline, its contents run off the
 * stage's edges, everything but the marked control has lost its colour, and its caption is under it, where a picture's
 * caption goes (an interface has its title on top).
 *
 * The stage is `inert` and hidden from assistive technology: the sentence beside it says what it shows. The caption is
 * not: it names the place. The outer size is fixed, whatever the contents are.
 */
export function Scene({
  place, spotlight, anchor = 'center', sceneKey, turn, still = false, children, className = '',
}: SceneProps) {
  // Not compiled: the spotlight measures after every render of the scene, so it must render with new contents too.
  'use no memo';
  return (
    <figure className={['gt-scene', className].filter(Boolean).join(' ')}>
      <div className="gt-scene__stage" ref={makeInert} aria-hidden="true">
        <div key={sceneKey} className={`gt-scene__world${turn && !still ? ` gt-scene__world--${turn}` : ''}`}>
          <div className={`gt-scene__contents gt-scene__contents--${anchor}`}>{children}</div>
          {spotlight && <Spotlight {...spotlight} still={still || spotlight.still} />}
        </div>
      </div>
      {place && (
        <figcaption className="gt-scene__caption"><span className="gt-visually-hidden">Picture of </span>{place}</figcaption>
      )}
    </figure>
  );
}
