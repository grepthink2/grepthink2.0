import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

function isShowcasePath(pathname: string) {
  return pathname === '/projects' || pathname.startsWith('/projects/');
}

export default function ScrollToTop() {
  const { pathname } = useLocation();
  const previousPathname = useRef<string | null>(null);

  useEffect(() => {
    const previous = previousPathname.current;
    previousPathname.current = pathname;
    if (previous && isShowcasePath(previous) && isShowcasePath(pathname)) return;
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
