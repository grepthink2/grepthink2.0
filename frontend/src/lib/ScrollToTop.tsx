import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/** Pages that open an item over their own list, at an address under it: the list keeps its place. */
const LISTS_THAT_STAY = ['/projects', '/app/help-center'];

const listAt = (pathname: string) =>
  LISTS_THAT_STAY.find((list) => pathname === list || pathname.startsWith(`${list}/`));

export default function ScrollToTop() {
  const { pathname } = useLocation();
  const previousPathname = useRef<string | null>(null);

  useEffect(() => {
    const previous = previousPathname.current;
    previousPathname.current = pathname;
    if (previous && listAt(previous) && listAt(previous) === listAt(pathname)) return;
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
