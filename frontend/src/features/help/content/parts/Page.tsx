import type { ReactNode } from 'react';
import './parts.scss';

interface PageProps {
  /** Contents from the top of the frame instead of its middle, for a scene anchored there. */
  top?: boolean;
  /** Less room round contents that only just fit. */
  tight?: boolean;
  children: ReactNode;
}

/** A region of a page: on the canvas, with room round it. */
export function Page({ top = false, tight = false, children }: PageProps) {
  return (
    <div className={['gt-scene-page', top && 'gt-scene-page--top', tight && 'gt-scene-page--tight'].filter(Boolean).join(' ')}>
      {children}
    </div>
  );
}
