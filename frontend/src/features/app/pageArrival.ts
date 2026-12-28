export type Arrival = 'across' | 'deeper' | null;
/** Where the press that led here was: in the page, on the header's title (its breadcrumbs), or anywhere else. */
export type PressOrigin = 'page' | 'title' | 'elsewhere';

/** The parts of an address under /app: `/app/projects/1/` is `['projects', '1']`. */
function partsOf(path: string): string[] {
  return path.split('/').filter(Boolean).slice(1);
}

/** Final Reviews has its address under TA Review's, and is a page beside it. */
const isFinalReviews = (parts: string[]) => parts[0] === 'ta-review' && parts[1] === 'final-reviews';

/**
 * The page an address opens. These addresses are one page each, whose tabs or panes have addresses of their own:
 * Modules and its TSR pages, TA Review and its assignments, Messages and its conversations, the Help Center and its guides.
 */
function pageOf(path: string): string {
  const parts = partsOf(path);
  const [first, second] = parts;
  if (first === 'messages' || first === 'help-center') return first;
  if (first === 'modules' && (second === undefined || second === 'tsr')) return first;
  if (first === 'ta-review' && !isFinalReviews(parts)) return first;
  return parts.join('/');
}

/** How deep an address is: 1 for a page the sidebar opens, more for what is under it. */
function depthOf(path: string): number {
  const parts = partsOf(path);
  return isFinalReviews(parts) ? parts.length - 1 : parts.length;
}

/** Whether `to` is above `from`: a page the sidebar opens, or the project whose board or document `from` is. */
function isAbove(to: string, from: string): boolean {
  if (depthOf(to) >= depthOf(from)) return false;
  return depthOf(to) === 1 || partsOf(to).slice(0, 2).join('/') === partsOf(from).slice(0, 2).join('/');
}

/**
 * How the page at `to` arrives: a fade from the sidebar, search and the like, from the right when a press in the page
 * goes deeper, and not at all on the way back or up, on a redirect, or between two addresses of one page.
 */
export function arrivalFor({ from, to, type, origin }: {
  /** Pathnames. */
  from: string;
  to: string;
  /** useNavigationType() */
  type: 'PUSH' | 'POP' | 'REPLACE';
  origin: PressOrigin;
}): Arrival {
  if (type !== 'PUSH' || pageOf(from) === pageOf(to)) return null;
  if (origin === 'elsewhere') return 'across';
  // The title's crumbs only lead up.
  if (origin === 'title' || isAbove(to, from)) return null;
  return depthOf(to) > depthOf(from) ? 'deeper' : 'across';
}
