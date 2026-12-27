import { lazy, Suspense, useLayoutEffect } from 'react';
import { ErrorBoundary } from '@components/ErrorBoundary/ErrorBoundary';
import { useMediaQuery } from '@/lib/useMediaQuery';

// A chunk of its own: only some windows show it. It shares no module with the entry: the bundler
// would split that into a chunk every visitor preloads.
const ScrollBar = lazy(() => import('./ScrollBar'));

/** Where the page draws its own bar. index.css hides the browser's in the same windows, from the first paint. */
const OWN_BAR = '(min-width: 768px) and (hover: hover) and (pointer: fine) and (forced-colors: none)';

/**
 * Has the browser make the page's scrollbar again. WebKit reads a scroller's `::-webkit-scrollbar` rules when it
 * makes the bar and not when they change, so in Safari a rule that starts or stops applying shows only then.
 * Nothing is painted in between.
 */
function remakeBrowserBar() {
  const html = document.documentElement;
  const { overflow } = html.style;
  html.style.overflow = 'hidden';
  void html.offsetHeight;
  html.style.overflow = overflow;
}

/** In place of our bar when it cannot be drawn: the browser's, until the page is loaded again. */
function BrowserBar() {
  useLayoutEffect(() => {
    // It asks index.css for the browser's bar back.
    document.documentElement.classList.add('browser-bar');
    remakeBrowserBar();
  }, []);
  return null;
}

/** The scrollbar of the page itself, on every route. The app mounts it once. */
export function PageScrollBar() {
  const own = useMediaQuery(OWN_BAR);
  useLayoutEffect(() => {
    if (!own) return;
    remakeBrowserBar();
    return remakeBrowserBar;
  }, [own]);
  if (!own) return null;
  return (
    <ErrorBoundary fallback={<BrowserBar />}>
      <Suspense fallback={null}>
        <ScrollBar />
      </Suspense>
    </ErrorBoundary>
  );
}
