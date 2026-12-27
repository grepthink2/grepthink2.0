import { useEffect, useRef, useState } from 'react';
import './stageLoop.scss';

/**
 * Says whether a scene's repeating moments may play: only while the stage they are on is in view. Put the ref on
 * anything the scene draws, and the class on each card that has a moment. Without IntersectionObserver there is no
 * class, so nothing plays and the cards are at their last frame.
 */
export function useStageLoop<T extends Element>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const stage = ref.current?.closest('.spotlight__stage');
    if (!stage || !globalThis.IntersectionObserver) return;
    const observer = new IntersectionObserver((entries) => {
      const latest = entries.at(-1);
      if (latest) setInView(latest.isIntersecting);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  if (!globalThis.IntersectionObserver) return [ref, ''] as const;
  return [ref, inView ? 'stage-loop stage-loop--playing' : 'stage-loop'] as const;
}
