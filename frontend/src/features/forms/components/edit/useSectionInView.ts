import { useSyncExternalStore } from 'react';

/** How far down the window a Section's top may be and still be the one being read: under the page's head. */
const READING_LINE = 240;

function subscribe(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true });
  window.addEventListener('resize', onChange);
  return () => {
    window.removeEventListener('scroll', onChange);
    window.removeEventListener('resize', onChange);
  };
}

function read(): string | null {
  const sections = Array.from(document.querySelectorAll<HTMLElement>('.fb-form [data-section]'));
  const above = sections.filter((s) => s.getBoundingClientRect().top < READING_LINE);
  return (above[above.length - 1] ?? sections[0])?.dataset.section ?? null;
}

/** The id of the Section being read, as the page scrolls. */
export const useSectionInView = (): string | null => useSyncExternalStore(subscribe, read);
