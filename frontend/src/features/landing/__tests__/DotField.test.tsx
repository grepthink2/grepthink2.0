import { useRef } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import DotField from '../components/DotField';
import Header from '../components/Header';
import { SECTION_IDS } from '../landing.config';
import { stubCanvas } from './stubCanvas';
import { stubMedia } from './stubMedia';
import { arrive, stubObserver } from './stubObserver';

const FRAME = 16; // the fake clock's
const WIDTH = 1440;
const FLIGHT = 720;

let y = 0;
let float = 0;
let resized: Array<() => void> = [];
let animate: ReturnType<typeof vi.fn>;
let canvas2d: ReturnType<typeof stubCanvas>;
let media: ReturnType<typeof stubMedia>;

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height }) as DOMRect;

beforeEach(() => {
  y = 0;
  float = 0;
  resized = [];
  animate = vi.fn();
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('innerHeight', 800); // the gather is done 360px down
  media = stubMedia({});
  canvas2d = stubCanvas();
  stubObserver();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized.push(callback);
      }
      observe() {}
      disconnect() {
        resized = [];
      }
    },
  );
  Element.prototype.animate = animate as unknown as Element['animate'];
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(900);
  // The header as Chrome lays it out at 1440px: the pill's box in it, wherever the float has the two.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
    if (this.matches('.landing-header')) return box(0, float, WIDTH, 85);
    if (this.matches('.landing-header__inner')) return box((WIDTH - 960) / 2, 12 + float, 960, 61);
    return box(0, 0, 0, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(41); // the links
  const computed = window.getComputedStyle.bind(window);
  vi.stubGlobal('getComputedStyle', (element: Element, pseudo?: string) => {
    if (pseudo) return { paddingTop: '14px', paddingLeft: '48px', minHeight: '48px', maxWidth: '1800px' };
    if (element.matches('.landing-header__inner')) return { paddingLeft: '28px', paddingRight: '22px' };
    if (element.matches('.landing-header')) return { transform: float ? `matrix(1, 0, 0, 1, 0, ${float})` : 'none' };
    return computed(element);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'animate');
});

function Page() {
  const header = useRef<HTMLElement>(null);
  return (
    <MemoryRouter>
      <Header ref={header} />
      <div className="landing__ground">
        <DotField header={header} />
      </div>
      <section id={SECTION_IDS.top} />
    </MemoryRouter>
  );
}

const header = () => screen.getByRole('banner');
const shade = () => Number.parseFloat(document.querySelector<HTMLElement>('.landing__ground')!.style.getPropertyValue('--gt-ground-shade'));
const drawn = (name: string) => Number.parseFloat(header().style.getPropertyValue(`--gt-pill-${name}`));
const scrollTo = (next: number) => {
  y = next;
  act(() => void window.dispatchEvent(new Event('scroll')));
};
const run = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const links = () =>
  within(screen.getByRole('navigation', { name: 'Primary' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('DotField', () => {
  it('takes the header over as the bar, each part as far from the pill as the bar has it', () => {
    render(<Page />);
    expect(header()).toHaveAttribute('data-drawn');
    expect(header()).not.toHaveAttribute('data-floating');
    expect([drawn('rest'), drawn('bar'), drawn('fill'), shade()]).toEqual([1, 1, 0, 1]);
    expect(drawn('y')).toBe(-4.5); // the bar's middle is 38px down, the pill's 42.5px
    expect(drawn('logo-x')).toBe(-220); // 48px from the edge, from 268px
    expect(drawn('nav-x')).toBe(214); // to 48px from the other edge, from 262px
    expect(drawn('wide') * (960 - 61)).toBeCloseTo(WIDTH); // its straight part is the window's width
    expect(drawn('tall') * 61).toBeCloseTo(76);
    expect(drawn('thin') * 61).toBeCloseTo(49);
    expect(canvas2d.painted()).toHaveLength(60 * 38);
    run(FRAME); // the header's own first look at the scroll
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gathers as far as the reader has scrolled and gives the dots back on the way up, with the links there throughout', () => {
    render(<Page />);
    run(FRAME);
    const all = links();
    expect(all).toEqual(['Product', 'Projects', 'Contact', 'Sign in', 'Get started']);

    scrollTo(90); // a quarter of the way
    run(FLIGHT);
    expect(shade()).toBe(0.75);
    expect(drawn('rest')).toBeGreaterThan(0);
    expect(drawn('rest')).toBeLessThan(1);
    // The bar's ground is clearing, more slowly than the bar moves, and the pill has none of its own yet.
    expect(drawn('bar')).toBeCloseTo(Math.sqrt(drawn('rest')));
    expect(drawn('bar')).toBeGreaterThan(drawn('rest'));
    expect(drawn('fill')).toBe(0);
    expect(header()).not.toHaveAttribute('data-floating');
    expect(canvas2d.painted()).toHaveLength(60 * 38);
    expect(links()).toEqual(all);
    expect(vi.getTimerCount()).toBe(0); // it waits for the reader

    scrollTo(94);
    run(FRAME);
    expect(shade()).toBeCloseTo(1 - 94 / 360);
    expect(vi.getTimerCount()).toBe(0);

    scrollTo(216); // the bar has the pill's shape, and the dots are still landing in it
    run(FLIGHT);
    expect([drawn('rest'), drawn('bar')]).toEqual([0, 0]);
    expect(drawn('fill')).toBeGreaterThan(0);
    expect(drawn('fill')).toBeLessThan(0.5);

    scrollTo(360);
    run(FLIGHT);
    expect([drawn('rest'), drawn('bar'), drawn('fill'), shade()]).toEqual([0, 0, 1, 0]);
    expect(header()).toHaveAttribute('data-floating');
    expect(header()).toHaveClass('landing-header--scrolled');
    expect(links()).toEqual(all);
    expect(vi.getTimerCount()).toBe(0);
    scrollTo(2000); // nothing more to gather
    expect(vi.getTimerCount()).toBe(1); // the header's own look
    run(FRAME);

    scrollTo(0);
    run(FRAME);
    expect(header()).not.toHaveAttribute('data-floating');
    run(FLIGHT);
    expect([drawn('rest'), drawn('fill'), shade()]).toEqual([1, 0, 1]);
    expect(canvas2d.painted()).toHaveLength(60 * 38);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is another way down the gather in a window of another height', () => {
    render(<Page />);
    scrollTo(180);
    run(FLIGHT);
    expect(shade()).toBe(0.5);
    vi.stubGlobal('innerHeight', 400); // done 240px down
    act(() => resized.forEach((tell) => tell()));
    run(FLIGHT);
    expect(shade()).toBe(0.25);
  });

  it('opens as the pill on a page that opens part-way down', () => {
    y = 500;
    render(<Page />);
    expect([drawn('rest'), drawn('fill')]).toEqual([0, 1]);
    expect(header()).toHaveAttribute('data-floating');
    expect(canvas2d.painted()).toEqual([]);
  });

  it('leaves the float from where it is, and measures without it', () => {
    y = 500;
    render(<Page />);
    float = 3;
    act(() => resized.forEach((tell) => tell()));
    expect(drawn('y')).toBe(-4.5);
    scrollTo(0);
    expect(animate).toHaveBeenCalledExactlyOnceWith(
      [{ transform: 'matrix(1, 0, 0, 1, 0, 3)' }, { transform: 'none' }],
      { duration: 160, easing: 'ease-out' },
    );
    float = 0;
    scrollTo(500);
    scrollTo(0);
    expect(animate).toHaveBeenCalledOnce();
  });

  it('stops drawing while the hero is off screen, and plays for a reader who is suddenly back at the top', () => {
    render(<Page />);
    scrollTo(3000);
    run(FRAME);
    act(() => arrive(`#${SECTION_IDS.top}`, false));
    expect(header()).toHaveAttribute('data-floating');
    expect(vi.getTimerCount()).toBe(0);
    scrollTo(0); // before the hero's observer has said a word
    run(80);
    expect(drawn('fill')).toBeLessThan(1);
    expect(drawn('fill')).toBeGreaterThan(0);
  });

  it('gives the header back whole when it goes', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { container, unmount } = render(<Page />);
    const node = header();
    const ground = container.querySelector<HTMLElement>('.landing__ground')!;
    scrollTo(100);
    run(160);
    unmount();
    expect(container.querySelector('canvas')).toBeNull();
    expect(node).not.toHaveAttribute('data-drawn');
    expect(node).not.toHaveAttribute('data-floating');
    expect(node.style).toHaveLength(0);
    expect(ground.style).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(resized).toEqual([]);
    expect(media.listeners()).toBe(0);
    expect(() => arrive(`#${SECTION_IDS.top}`, true)).toThrow();
    expect(remove.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(2); // the header's and this one's
  });

  it("clears the bar's ground as it becomes the pill, and brings the pill's in with the dots", () => {
    render(<Page />);
    const inner = '.landing-header[data-drawn] .landing-header__inner';
    const opacity = (selector: string) =>
      cssRules(selector, 'screen')
        .map((rule) => rule.getPropertyValue('opacity'))
        .join('');
    expect(opacity(`${inner}::before`)).toBe('var(--gt-pill-bar)');
    expect(opacity(`${inner}::after`)).toBe('var(--gt-pill-fill)');
    // The logo and the links are light: they are as strong as the ground under them.
    for (const part of ['logo', 'nav']) {
      expect(opacity(`.landing-header[data-drawn] .landing-header__${part}`), part).toBe(
        'max(var(--gt-pill-bar), var(--gt-pill-fill))',
      );
    }
    // A reader in the header by keyboard, or with the phone menu open, keeps a ground and the links the whole way.
    expect(opacity(`${inner}:has(:focus-visible, [aria-expanded=true])::before`)).toBe('max(var(--gt-pill-bar), 1 - var(--gt-pill-fill))');
    expect(opacity(`${inner}:has(:focus-visible, [aria-expanded=true]) > *`)).toBe('1');
  });

  it("switches the header's own morph off while it draws", () => {
    render(<Page />);
    for (const part of ['', ' .landing-header__inner', ' .landing-header__logo img']) {
      expect(cssRules(`.landing-header[data-drawn]${part}`, 'screen')[0].getPropertyValue('transition')).toMatch(/^none/);
    }
    // The page's CSS grid gives way to the canvas in the same moment.
    expect(cssRules('.landing-header[data-drawn] + .landing__ground::before', 'screen')[0].getPropertyValue('content')).toBe('none');
    expect(cssRules('.landing-header[data-drawn] + .landing__ground::after', 'screen')[0].getPropertyValue('transition')).toMatch(/^none/);
  });
});
