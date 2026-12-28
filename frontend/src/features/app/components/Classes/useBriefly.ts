import { useCallback, useEffect, useRef, useState } from 'react';

/** A value that goes back to null by itself after `ms`: the "Copied" of the button just pressed. A new one starts the time again. */
export function useBriefly<T>(ms: number): [value: T | null, show: (value: T | null) => void] {
  const [value, setValue] = useState<T | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = useCallback((next: T | null) => {
    window.clearTimeout(timer.current);
    setValue(next);
    if (next !== null) timer.current = window.setTimeout(() => setValue(null), ms);
  }, [ms]);
  return [value, show];
}
