import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LandingPage from '../LandingPage';
import { PINNED_QUERY } from '../components/spotlights/Trio';
import { SECTIONS } from '../landing.config';
import { stubMedia } from './stubMedia';

const originalScrollIntoView = Element.prototype.scrollIntoView;
let scrolledTo: Element[] = [];

beforeEach(() => {
  scrolledTo = [];
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolledTo.push(this);
  };
});

afterEach(() => {
  Element.prototype.scrollIntoView = originalScrollIntoView;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const renderAt = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <LandingPage />
    </MemoryRouter>,
  );

/** The rail comes in a chunk of its own, once the page is there. */
const railOf = (container: HTMLElement) =>
  waitFor(() => {
    const rail = container.querySelector<HTMLElement>('.landing-rail');
    if (!rail) throw new Error('no rail yet');
    return rail;
  });

describe('LandingPage', () => {
  it('renders the seven sections in order', () => {
    const { container } = renderAt();
    expect(Array.from(container.querySelectorAll('section[id]')).map((section) => section.id)).toEqual([
      'top',
      'observe',
      'account',
      'build',
      'building-with-ai',
      'run-the-course',
      'projects',
    ]);
  });

  it('names every section by its heading', () => {
    renderAt();
    for (const name of [
      "See every team's work",
      'Know where every team stands',
      'Who did what, on the record',
      'Their own assistant fills the board',
      'Prompting and praying is not a process',
      'Everything else a project course needs',
      'What teams built for their sponsors',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('marks exactly one section as coming soon', () => {
    const { container } = renderAt();
    expect(screen.getAllByText('Soon')).toHaveLength(1);
    expect(container.querySelectorAll('.spotlight__stage--preview')).toHaveLength(1);
  });

  it('keeps every stage out of the accessibility tree and out of the tab order', () => {
    const { container } = renderAt();
    const stages = container.querySelectorAll('.spotlight__stage, .hero__board');
    expect(stages).toHaveLength(5);
    stages.forEach((stage) => {
      expect(stage).toHaveAttribute('aria-hidden', 'true');
      expect(stage).toHaveAttribute('inert');
    });
  });

  it('links the header and the footer to sections that exist', () => {
    const { container } = renderAt();
    const hashes = Array.from(
      container.querySelectorAll('header a[href^="/#"], footer a[href^="/#"]'),
      (link) => link.getAttribute('href')!.slice(2),
    );
    expect(hashes.length).toBeGreaterThanOrEqual(6);
    for (const id of hashes) expect(container.querySelector(`section[id="${id}"]`)).not.toBeNull();
  });

  it('links the header and footer to the project showcase', () => {
    renderAt();
    const primary = screen.getByRole('navigation', { name: 'Primary' });
    const footer = screen.getByRole('contentinfo');
    expect(within(primary).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
    expect(within(footer).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
  });

  it('scrolls to the section named in the address', () => {
    renderAt('/#account');
    expect(scrolledTo).toEqual([document.getElementById('account')]);
  });

  it('opens at the top for an address the page no longer has', () => {
    renderAt('/#messaging');
    expect(scrolledTo).toEqual([]);
  });

  it('says none of what the app cannot do', () => {
    const { container } = renderAt();
    expect(container.textContent).not.toMatch(/auto-assign|by skills|history of every move|Milestones|Discord/i);
  });

  it('puts the rail after the page and before the footer, with a mark for each section in order', async () => {
    stubMedia({ '(min-width: 768px)': true });
    const { container } = renderAt();
    const rail = await railOf(container);
    expect(rail).toHaveAttribute('aria-label', 'On this page');
    expect(rail.previousElementSibling).toBe(container.querySelector('main'));
    expect(rail.nextElementSibling).toBe(container.querySelector('footer'));
    const ids = Array.from(container.querySelectorAll('section[id]'), (section) => section.id);
    expect(SECTIONS.map(({ id }) => id)).toEqual(ids);
    expect(Array.from(rail.querySelectorAll('a'), (mark) => mark.getAttribute('href'))).toEqual(ids.map((id) => `/#${id}`));
  });

  it('leaves the rail out of a window too narrow for it, and never fetches it there', async () => {
    const { container } = renderAt(); // jsdom's window is 1024px wide
    await screen.findByRole('link', { name: /Dell LCBot/ }); // the page's other chunk has arrived
    expect(container.querySelector('.landing-rail')).toBeNull();
  });

  it('is three bands and a still rail without matchMedia or ResizeObserver', async () => {
    vi.stubGlobal('matchMedia', undefined);
    vi.stubGlobal('ResizeObserver', undefined);
    const listen = vi.spyOn(window, 'addEventListener');
    const { container, unmount } = renderAt();
    expect(container.querySelectorAll('.spotlight__stage')).toHaveLength(4);
    expect((await railOf(container)).querySelectorAll('a')).toHaveLength(7);
    // The header's own scroll listener, and no other.
    expect(listen.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(1);
    expect(unmount).not.toThrow();
  });
});

describe('LandingPage, wide', () => {
  const MOTION = '(prefers-reduced-motion: reduce)';
  const VIEWPORT = 1000;
  const TALL = 1000;
  let y = 0;

  // Seven sections, each as tall as the window, and nothing after them.
  beforeEach(() => {
    y = 0;
    const ids: string[] = SECTIONS.map(({ id }) => id);
    vi.stubGlobal('innerHeight', VIEWPORT);
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
      frame(0);
      return 1;
    });
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(ids.length * TALL);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
      return { top: Math.max(0, ids.indexOf(this.id)) * TALL - y } as DOMRect;
    });
  });

  const scrollTo = (next: number) => {
    y = next;
    act(() => void window.dispatchEvent(new Event('scroll')));
  };
  const scene = (container: HTMLElement) => container.querySelector('.trio__scene[data-active]')?.className;
  const here = (container: HTMLElement) => container.querySelector('.landing-rail [aria-current="location"]')?.textContent;

  it('shows the scene and lights the mark of the section the reader is in', async () => {
    stubMedia({ [PINNED_QUERY]: true, '(min-width: 768px)': true });
    const { container } = renderAt();
    await railOf(container);
    const seen = [0, 1, 2, 3, 4, 5, 6].map((index) => {
      scrollTo(index * TALL);
      return [here(container), /(\w+)-stage/.exec(scene(container) ?? '')?.[1]];
    });
    // Before the three and after them, the stage rests on the nearest.
    expect(seen).toEqual([
      ['Top', 'observe'],
      ['Observe', 'observe'],
      ['Account', 'account'],
      ['Build', 'build'],
      ['Building with AI', 'build'],
      ['Run the course', 'build'],
      ['Projects', 'build'],
    ]);
  });

  it('goes from the hero to the projects without showing the scenes it passes', async () => {
    stubMedia({ [PINNED_QUERY]: true, '(min-width: 768px)': true });
    const { container } = renderAt();
    await railOf(container);
    scrollTo(6 * TALL);
    expect(here(container)).toBe('Projects');
    expect(scene(container)).toContain('build-stage');
    expect(container.querySelector('.trio__scene.account-stage')).not.toHaveAttribute('data-shown');
  });

  it('is right at once when it opens part-way down', async () => {
    stubMedia({ [PINNED_QUERY]: true, '(min-width: 768px)': true });
    y = 3 * TALL;
    const { container } = renderAt();
    await railOf(container);
    expect(here(container)).toBe('Build');
    expect(scene(container)).toContain('build-stage');
    expect(container.querySelector<HTMLElement>('.landing-rail')?.style.getPropertyValue('--gt-rail-progress')).toBe('0.5000');
  });

  it('unpins and steps the trail when reduced motion is switched on mid-visit', async () => {
    const media = stubMedia({ [PINNED_QUERY]: true, '(min-width: 768px)': true, [MOTION]: false });
    const { container } = renderAt();
    await railOf(container);
    const progress = () => container.querySelector<HTMLElement>('.landing-rail')?.style.getPropertyValue('--gt-rail-progress');
    scrollTo(2 * TALL);
    expect(progress()).toBe('0.3333');
    act(() => {
      media.set(MOTION, true);
      media.set(PINNED_QUERY, false);
    });
    expect(container.querySelector('.trio--pinned')).toBeNull();
    expect(container.querySelectorAll('.spotlight__stage')).toHaveLength(4);
    expect(here(container)).toBe('Account');
    expect(progress()).toBe('0.2583'); // Account's own mark: 45% of a window before its top
  });
});
