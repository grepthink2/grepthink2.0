import React from 'react';
import { Spotlight } from './Spotlight.jsx';

/**
 * Scene — a small, inert picture of one piece of the interface, built from the kit at its real size, with the one
 * control a step is about marked.
 *
 * It reads as a picture for four reasons: it stands on a sunken stage inside a hairline, its contents run off the
 * stage's edges, everything but the marked control has lost its colour, and its caption is under it, where a
 * picture's caption goes (an interface has its title on top).
 *
 * The stage is `inert` and hidden from assistive technology: the step's sentence says what it shows. The caption is
 * not: it names the place. The outer size is fixed, whatever the contents are.
 */
export function Scene({ place, spotlight, anchor = 'center', sceneKey, turn, still = false, children, className = '' }) {
  // `inert` as an attribute, so that React 18 and 19 both set it, before the first paint.
  const stage = React.useCallback((el) => { el?.setAttribute('inert', ''); }, []);
  return (
    <figure className={['gt-scene', className].filter(Boolean).join(' ')}>
      <div className="gt-scene__stage" ref={stage} aria-hidden="true">
        <div key={sceneKey} className={['gt-scene__world', turn && !still ? `gt-scene__world--${turn}` : ''].filter(Boolean).join(' ')}>
          <div className={`gt-scene__contents gt-scene__contents--${anchor}`}>{children}</div>
          {spotlight ? <Spotlight {...spotlight} still={still || spotlight.still} /> : null}
        </div>
      </div>
      {place ? <figcaption className="gt-scene__caption"><span className="gt-visually-hidden">Picture of </span>{place}</figcaption> : null}
    </figure>
  );
}
