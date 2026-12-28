// In a file of its own: motion.ts is in the first download, for the shell's cards, and only charts and lists wait for
// the screen.

/** Whether any of the element's box is in the window. An element that is not drawn has no box. */
function inWindow(el: Element): boolean {
  if (el.getClientRects().length === 0) return false;
  const box = el.getBoundingClientRect();
  return box.bottom >= 0 && box.right >= 0 && box.top <= window.innerHeight && box.left <= window.innerWidth;
}

/** Runs `seen` once, when the element is in the window: at once if it is, and where IntersectionObserver is missing. Returns the cancel. */
export function whenOnScreen(el: Element, seen: () => void): () => void {
  if (typeof IntersectionObserver !== 'function' || inWindow(el)) {
    seen();
    return () => {};
  }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    seen();
  });
  observer.observe(el);
  return () => observer.disconnect();
}
