import { useEffect, useRef, type RefObject } from 'react';

/** Whether the component is still in the page, for what it does after an answer it waited for. */
export function useAlive(): RefObject<boolean> {
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}
