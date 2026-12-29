import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import ScrollBar from '../ScrollBar';
import { stubMedia } from '@features/landing/__tests__/stubMedia';

const REDUCED = '(prefers-reduced-motion: reduce)';
const FRAME = 16; // the fake clock's
const WIDTH = 1200;

// A window 800px tall on a document of 6400px: it scrolls 5600px, and the bar is 100px of an 800px track.
const layout = { viewport: 800, content: 6400, scrollY: 0, top: 0 };
let resized: Array<() => void> = [];
const html = document.documentElement;

beforeEach(() => {
  Object.assign(layout, { viewport: 800, content: 6400, scrollY: 0, top: 0 });
  resized = [];
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'],
  });
  vi.stubGlobal('innerWidth', WIDTH);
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
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => layout.scrollY);
  vi.spyOn(html, 'clientHeight', 'get').mockImplementation(() => layout.viewport);
  vi.spyOn(html, 'scrollHeight', 'get').mockImplementation(() => layout.content);
  vi.stubGlobal('scrollTo', vi.fn(({ top }: { top: number }) => scrollTo(top)));
  Element.prototype.setPointerCapture = vi.fn();
  // The bar's own box, which is its track.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ top: layout.top, height: layout.viewport - layout.top }) as DOMRect,
  );
});

afterEach(() => {
  document.body.style.overflow = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'setPointerCapture');
});

/** Scrolls as the browser does: within the page, telling the window if it moved. */
function scrollTo(top: number) {
  const next = Math.min(layout.content - layout.viewport, Math.max(0, top));
  if (next === layout.scrollY) return;
  layout.scrollY = next;
  window.dispatchEvent(new Event('scroll'));
}
const frames = (count = 1) => act(() => void vi.advanceTimersByTime(count * FRAME));
/** Scrolls at a steady speed, in px a second, for some frames. */
const scrollAt = (speed: number, count: number) => {
  for (let i = 0; i < count; i++) {
    scrollTo(layout.scrollY + (speed * FRAME) / 1000);
    frames();
  }
};


function renderBar({ settled = true } = {}) {
  const view = render(
    <MemoryRouter initialEntries={['/one']}>
      <Link to="/two">Another page</Link>
      <ScrollBar />
    </MemoryRouter>,
  );
  if (settled) wait(500); // past the time a page that opens is put in its place
  const bar = view.container.querySelector<HTMLElement>('.page-scrollbar')!;
  const read = (name: string) => Number(bar.style.getPropertyValue(`--gt-bar-${name}`));
  return { ...view, bar, shape: () => ({ y: read('y'), length: read('length'), thick: read('thick'), speed: read('speed') }) };
}
const REST = { length: 100, thick: 6, speed: 0 };
const press = (bar: HTMLElement, clientY: number, more = {}) =>
  fireEvent.pointerDown(bar, { button: 0, isPrimary: true, pointerId: 1, clientY, ...more });
const move = (bar: HTMLElement, clientY: number, clientX = WIDTH - 5) =>
  fireEvent.pointerMove(bar, { pointerId: 1, buttons: 1, clientX, clientY });
/** The mouse somewhere on the page, not on the bar. */
const point = (clientX: number, more = {}) => fireEvent.pointerMove(document.body, { clientX, clientY: 300, ...more });
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const openAnotherPage = () => fireEvent.click(screen.getByText('Another page'));
const shown = (bar: HTMLElement) => 'shown' in bar.dataset;

describe('its place', () => {
  it('is right before any scroll, on a page opened part-way down', () => {
    layout.scrollY = 2800;
    expect(renderBar().shape()).toEqual({ y: 350, ...REST });
  });

  it('follows the scroll at the next frame, with nothing between', () => {
    const { bar, shape } = renderBar();
    scrollTo(2800);
    frames();
    // The end that leads is where the scroll puts it, whatever the length.
    expect(shape().y + shape().length).toBeCloseTo(450, 1);
    scrollTo(1400);
    frames();
    expect(bar.dataset.direction).toBe('up');
    frames(60);
    expect(shape()).toEqual({ y: 175, ...REST });
  });

  it('follows a change of the page or the window', () => {
    const { shape } = renderBar();
    layout.content = 8000;
    act(() => resized.forEach((callback) => callback()));
    expect(shape().length).toBe(80);
    layout.viewport = 1000;
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(shape().length).toBe(125);
  });

  it('is not there on a page that does not scroll', () => {
    layout.content = 800;
    const { bar } = renderBar();
    expect(bar.hidden).toBe(true);
    layout.content = 1600;
    act(() => resized.forEach((callback) => callback()));
    expect(bar.hidden).toBe(false);
  });
});

describe('its shape', () => {
  it('stretches with speed and goes back to rest', () => {
    const { shape } = renderBar();
    scrollAt(3000, 50);
    const fast = shape();
    expect(fast.length).toBeGreaterThan(158);
    expect(fast.thick).toBeGreaterThan(9.8);
    expect(fast.speed).toBeGreaterThan(0.97);
    frames(60);
    expect(shape()).toEqual({ y: expect.any(Number), ...REST });
  });

  it('stretches less at half the speed', () => {
    const { shape } = renderBar();
    scrollAt(1500, 50);
    expect(shape().speed).toBeCloseTo(0.5, 1);
    expect(shape().thick).toBeCloseTo(8, 1);
  });

  it('says which way it went last, and still says so at rest', () => {
    const { bar } = renderBar();
    expect(bar.dataset.direction).toBe('down');
    scrollAt(1000, 5);
    scrollAt(-1000, 2);
    expect(bar.dataset.direction).toBe('up');
    frames(60);
    expect(bar.dataset.direction).toBe('up');
  });

  it('runs no frame until the page scrolls, and none once it is at rest', () => {
    const { shape } = renderBar();
    expect(vi.getTimerCount()).toBe(0);
    scrollTo(300);
    scrollTo(600);
    expect(vi.getTimerCount()).toBe(2); // the frame, and the wait to hide
    frames(60);
    expect(shape().speed).toBe(0);
    expect(vi.getTimerCount()).toBe(1);
    wait(1000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('never leaves rest with reduced motion, and takes one frame a scroll', () => {
    stubMedia({ [REDUCED]: true });
    const { bar, shape } = renderBar();
    scrollAt(3000, 20);
    expect(shape()).toEqual({ y: expect.any(Number), ...REST });
    expect(shape().y).toBeCloseTo((layout.scrollY / 5600) * 700, 1);
    expect(bar.dataset.direction).toBe('down');
    expect(vi.getTimerCount()).toBe(1); // the wait to hide
  });

  it('eases back to rest when reduced motion is switched on', () => {
    const media = stubMedia({ [REDUCED]: false });
    const { shape } = renderBar();
    scrollAt(3000, 20);
    expect(shape().speed).toBeGreaterThan(0.5);
    media.set(REDUCED, true);
    scrollAt(3000, 12);
    expect(shape().speed).toBeLessThan(0.4);
    frames(60);
    expect(shape()).toEqual({ y: expect.any(Number), ...REST });
  });
});

describe('the pointer', () => {
  it('drags the page with the bar', () => {
    const { bar } = renderBar();
    press(bar, 50);
    expect(bar.dataset.held).toBe('');
    expect(bar.setPointerCapture).toHaveBeenCalledWith(1);
    move(bar, 400); // half the track the bar has to go
    expect(layout.scrollY).toBe(2800);
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 2800, behavior: 'instant' });
    move(bar, 5000);
    expect(layout.scrollY).toBe(5600);
    move(bar, 120);
    expect(layout.scrollY).toBe(560);
    fireEvent.pointerUp(bar, { pointerId: 1 });
    expect(bar.dataset.held).toBeUndefined();
    move(bar, 300);
    expect(layout.scrollY).toBe(560);
  });

  it.each(['pointerCancel', 'lostPointerCapture'] as const)('lets go on %s', (end) => {
    const { bar } = renderBar();
    press(bar, 50);
    fireEvent[end](bar, { pointerId: 1 });
    expect(bar.dataset.held).toBeUndefined();
    move(bar, 400);
    expect(layout.scrollY).toBe(0);
  });

  it('pages down and up from the track, without being held', () => {
    const { bar } = renderBar();
    press(bar, 700);
    expect(layout.scrollY).toBe(700);
    expect(bar.dataset.held).toBeUndefined();
    fireEvent.pointerUp(bar, { pointerId: 1 });
    act(() => void vi.advanceTimersByTime(2000));
    expect(layout.scrollY).toBe(700);
    press(bar, 10);
    expect(layout.scrollY).toBe(0);
  });

  it('pages on while the track is held, until the bar gets to the pointer', () => {
    const { bar } = renderBar();
    press(bar, 400);
    act(() => void vi.advanceTimersByTime(390));
    expect(layout.scrollY).toBe(700);
    act(() => void vi.advanceTimersByTime(20));
    expect(layout.scrollY).toBe(1400);
    act(() => void vi.advanceTimersByTime(3000));
    expect(layout.scrollY).toBe(2800); // the bar is from 350 to 450
  });

  it.each([
    ['another button', { button: 2 }],
    ['a second finger', { isPrimary: false }],
    ['a right click made with Control', { ctrlKey: true }],
  ])('leaves %s alone', (_what, more) => {
    const { bar } = renderBar();
    press(bar, 50, more);
    press(bar, 700, more);
    expect(bar.dataset.held).toBeUndefined();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('neither selects text nor takes the focus', () => {
    const { bar } = renderBar();
    expect(fireEvent.mouseDown(bar)).toBe(false); // its default is prevented
    expect(bar.querySelectorAll('[tabindex], a, button')).toHaveLength(0);
    expect(bar).not.toHaveAttribute('tabindex');
    expect(bar).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('when it shows', () => {
  it('is hidden until the page scrolls, and again a second after the last scroll', () => {
    const { bar } = renderBar();
    expect(shown(bar)).toBe(false);
    scrollTo(300);
    expect(shown(bar)).toBe(true);
    wait(900);
    scrollTo(600);
    wait(990);
    expect(shown(bar)).toBe(true);
    wait(20);
    expect(shown(bar)).toBe(false);
  });

  it('shows for a mouse in the last 32px of the window, for as long as it stays', () => {
    const { bar } = renderBar();
    point(WIDTH - 33);
    expect(shown(bar)).toBe(false);
    point(WIDTH - 32);
    expect(shown(bar)).toBe(true);
    wait(5000);
    expect(shown(bar)).toBe(true);
    point(600);
    wait(990);
    expect(shown(bar)).toBe(true);
    wait(20);
    expect(shown(bar)).toBe(false);
  });

  it('takes no notice of a finger there', () => {
    const { bar } = renderBar();
    point(WIDTH - 5, { pointerType: 'touch' });
    expect(shown(bar)).toBe(false);
  });

  it('hides once the mouse leaves the window from it', () => {
    const { bar } = renderBar();
    point(WIDTH - 5);
    fireEvent.pointerLeave(html);
    wait(1010);
    expect(shown(bar)).toBe(false);
  });

  it('stays while it is held, and hides a second after it is let go far from the edge', () => {
    const { bar } = renderBar();
    point(WIDTH - 5);
    press(bar, 50);
    move(bar, 60, 100);
    fireEvent.pointerLeave(html);
    wait(5000);
    expect(shown(bar)).toBe(true);
    fireEvent.pointerUp(bar, { pointerId: 1, clientX: 100 });
    wait(990);
    expect(shown(bar)).toBe(true);
    wait(20);
    expect(shown(bar)).toBe(false);
  });

  it('goes at once when a dialog opens, with the mouse still on it', async () => {
    const { bar } = renderBar();
    point(WIDTH - 5);
    document.body.style.overflow = 'hidden';
    await Promise.resolve(); // observers are told in a microtask
    expect(shown(bar)).toBe(false);
  });

  it('does not show for the scroll that puts a reloaded page back in its place', () => {
    const { bar, shape } = renderBar({ settled: false });
    scrollTo(2800);
    expect(shape()).toEqual({ y: 350, ...REST });
    expect(shown(bar)).toBe(false);
  });

  it('hides after a drag let go past the edge of the window', () => {
    const { bar } = renderBar();
    point(WIDTH - 5);
    press(bar, 50);
    move(bar, 60, WIDTH + 80);
    fireEvent.pointerUp(bar, { pointerId: 1 });
    wait(1010);
    expect(shown(bar)).toBe(false);
  });

  it('lets go at the first move with no button down, when the release was never heard', () => {
    const { bar } = renderBar();
    press(bar, 50);
    point(600);
    fireEvent.pointerMove(bar, { pointerId: 1, buttons: 0, clientX: 600, clientY: 400 });
    expect(bar.dataset.held).toBeUndefined();
    expect(layout.scrollY).toBe(0);
    wait(1010);
    expect(shown(bar)).toBe(false);
  });

  it('neither shows nor moves the page behind a dialog that locks it', () => {
    const { bar } = renderBar();
    document.body.style.overflow = 'hidden';
    point(WIDTH - 5);
    expect(shown(bar)).toBe(false);
    document.body.style.overflow = '';
    point(WIDTH - 5);
    expect(shown(bar)).toBe(true);
    // Opened by keyboard while the mouse is on the bar.
    document.body.style.overflow = 'hidden';
    press(bar, 700);
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(shown(bar)).toBe(false);
  });

  it('lets go of a page that locks while the bar is held', () => {
    const { bar } = renderBar();
    press(bar, 50);
    document.body.style.overflow = 'hidden';
    move(bar, 400);
    expect(layout.scrollY).toBe(0);
    expect(bar.dataset.held).toBeUndefined();
  });

  it('measures the page again as it comes back', () => {
    const { bar, shape } = renderBar();
    layout.content = 8000; // and nothing told it
    point(WIDTH - 5);
    expect(shape().length).toBe(80);
    layout.content = 800;
    point(600);
    wait(1010);
    point(WIDTH - 5);
    expect(bar.hidden).toBe(true);
  });

  it('follows a change of page without showing or stretching, and then shows as ever', () => {
    layout.scrollY = 2800;
    const { bar, shape } = renderBar();
    openAnotherPage();
    scrollTo(0);
    frames(2);
    expect(shape()).toEqual({ y: 0, ...REST });
    expect(shown(bar)).toBe(false);
    wait(510);
    scrollTo(300);
    expect(shown(bar)).toBe(true);
  });

  it('goes with the page it was showing on', () => {
    const { bar } = renderBar();
    scrollTo(2800);
    frames();
    openAnotherPage();
    expect(shown(bar)).toBe(false);
  });

  it('starts its track below what covers the top of the window', () => {
    layout.top = 44;
    const { bar, shape } = renderBar();
    expect(shape().length).toBe(94.5);
    press(bar, 44 + 100); // just past the bar's end
    expect(layout.scrollY).toBe(700);
    const [track] = cssRules('html:has(.app-view--previewing) .page-scrollbar');
    expect(track.getPropertyValue('top')).toBe('44px');
  });

  it('leaves to the right quicker than it arrives, and takes no pointer while hidden', () => {
    renderBar();
    const [hidden] = cssRules('.page-scrollbar').filter((rule) => rule.getPropertyValue('opacity'));
    expect(hidden.getPropertyValue('opacity')).toBe('0');
    expect(hidden.getPropertyValue('pointer-events')).toBe('none');
    expect(hidden.getPropertyValue('transform')).toBe('translateX(calc(var(--gt-travel-sm) * var(--gt-motion)))');
    expect(hidden.getPropertyValue('transition')).toBe('opacity var(--gt-dur-fast) var(--gt-ease-leave), transform var(--gt-dur-fast) var(--gt-ease-leave)');
    const [on] = cssRules('.page-scrollbar[data-shown]');
    expect(on.getPropertyValue('opacity')).toBe('1');
    expect(on.getPropertyValue('pointer-events')).toBe('auto');
    expect(on.getPropertyValue('transform')).toBe('none');
    expect(on.getPropertyValue('transition')).toBe('opacity var(--gt-dur-base) var(--gt-ease-settle), transform var(--gt-dur-base) var(--gt-ease-settle)');
  });

  it("keeps its fades under reduced motion, past the app's switch that ends every transition", () => {
    renderBar();
    for (const [selector, time] of [
      ['.page-scrollbar', '--gt-dur-fast'],
      ['.page-scrollbar[data-shown]', '--gt-dur-base'],
      ['.page-scrollbar::before', '--gt-dur-fast'],
      ['.page-slug-end', '--gt-dur-fast'],
    ]) {
      const [rule] = cssRules(selector, REDUCED).filter((style) => style.getPropertyValue('transition-duration'));
      expect(rule.getPropertyValue('transition-duration'), selector).toBe(`var(${time})`);
      expect(rule.getPropertyPriority('transition-duration'), selector).toBe('important');
    }
  });
});

describe("the browser's own bar", () => {
  it('comes back in print and in forced colours, where this one is not drawn', () => {
    renderBar();
    expect(cssRules('.page-scrollbar', 'print')[0].getPropertyValue('display')).toBe('none');
    expect(cssRules('.page-scrollbar', 'forced-colors: active')[0].getPropertyValue('display')).toBe('none');
  });
});

describe('what it leaves behind', () => {
  it('stops listening, and leaves no frame or timer', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { bar, unmount } = renderBar();
    scrollTo(300);
    press(bar, 700);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(remove.mock.calls.map(([type]) => type)).toEqual(expect.arrayContaining(['scroll', 'resize']));
  });

  it('works without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const { shape, unmount } = renderBar();
    scrollTo(2800);
    frames(60);
    expect(shape().y).toBe(350);
    expect(unmount).not.toThrow();
  });
});

describe('its drawing', () => {
  it('has a point at the end that leads, drawn under the green', () => {
    renderBar();
    const [head] = cssRules('.page-scrollbar__head');
    expect(head.getPropertyValue('transform')).toContain('--gt-bar-length');
    expect(head.getPropertyValue('z-index')).toBe('-1');
    expect(cssRules('.page-scrollbar[data-direction=up] .page-scrollbar__head')[0].getPropertyValue('transform')).toBe('none');
  });

  it('moves by transform alone, with no easing of its own', () => {
    renderBar();
    for (const part of ['__thumb', '__thumb::before', '__thumb::after', '__body', '__head']) {
      const all = (property: string) =>
        cssRules(`.page-scrollbar${part}`)
          .map((rule) => rule.getPropertyValue(property))
          .join('');
      expect(all('transform'), part).toContain('--gt-bar-');
      // The one transition is of the number that holds the slug's head out under the pointer.
      expect(all('transition').replace('--gt-slug-floor var(--gt-dur-fast) var(--gt-ease-leave)', ''), part).toBe('');
      expect(all('animation'), part).toBe('');
      expect(all('top') + all('width') + all('height'), part).not.toContain('var(');
    }
  });
});

describe('its slug', () => {
  const out = '.page-scrollbar[data-direction=down] .page-slug-end--bottom .page-slug';
  const outUp = '.page-scrollbar[data-direction=up] .page-slug-end--top .page-slug';
  const value = (selector: string, property: string, condition?: string) =>
    cssRules(selector, condition)
      .map((rule) => rule.getPropertyValue(property))
      .join('');

  it('has a head with two eye stalks at each end of the bar', () => {
    const { bar } = renderBar();
    const ends = bar.querySelectorAll('.page-scrollbar__head > .page-slug-end');
    expect(Array.from(ends, (end) => end.className)).toEqual([
      'page-slug-end page-slug-end--top',
      'page-slug-end page-slug-end--bottom',
    ]);
    for (const end of ends) {
      expect(end.querySelectorAll('.page-slug__head')).toHaveLength(1);
      expect(end.querySelectorAll('.page-slug__stalk')).toHaveLength(2);
      expect(end.querySelectorAll('.page-slug__stalk > .page-slug__stem + .page-slug__eye')).toHaveLength(2);
    }
  });

  it('lets out only the head at the end that leads, after the other has gone in', () => {
    renderBar();
    expect(value('.page-slug', '--gt-slug-gate')).toBe('0');
    expect(value('.page-slug', 'transition')).toBe('--gt-slug-gate var(--gt-dur-fast) var(--gt-ease-leave)');
    for (const selector of [out, outUp]) {
      expect(value(selector, '--gt-slug-gate'), selector).toBe('1');
      expect(value(selector, 'transition'), selector).toBe(
        '--gt-slug-gate var(--gt-dur-base) var(--gt-ease-settle) var(--gt-dur-fast)',
      );
    }
    // Each stays with its own end of the bar, whichever end the head's point is at.
    expect(value('.page-scrollbar[data-direction=down] .page-slug-end--top', 'transform')).toContain('--gt-bar-length) * -1px');
    expect(value('.page-scrollbar[data-direction=up] .page-slug-end--bottom', 'transform')).toContain('--gt-bar-length) * 1px');
  });

  it('comes out with the speed, and no further than the gate and the pointer allow', () => {
    renderBar();
    const head = value('.page-slug', '--head-out');
    expect(head).toContain('var(--gt-bar-speed) * 20');
    expect(head).toContain('var(--gt-slug-floor)');
    expect(head).toMatch(/^min\(.*var\(--gt-slug-gate\)\)$/);
    expect(value('.page-slug', '--stalk-out')).toContain('(var(--gt-bar-speed) - 0.02) * 12.5');
    expect(value('.page-slug__lead', 'transform')).toBe('translateY(calc(var(--head-out) * 10.5px))');
    // Not drawn while it is tucked under the bar.
    expect(value('.page-slug__head', 'opacity')).toBe('clamp(0, var(--head-out) * 6, 1)');
  });

  it('is gold, outlined and stalked in the blue of the mark', () => {
    renderBar();
    expect(value('.page-slug__head', 'background')).toBe('var(--gt-gold)');
    expect(value('.page-slug__head', 'box-shadow')).toContain('var(--gt-ucsc-blue)');
    expect(value('.page-slug__stem', 'background')).toBe('var(--gt-ucsc-blue)');
    expect(value('.page-slug__stem', 'box-shadow')).toContain('var(--gt-gold)');
  });

  it('holds its head part of the way out under the pointer, and all of it while held', () => {
    renderBar();
    expect(value('.page-scrollbar__thumb', '--gt-slug-floor')).toBe('0');
    expect(value('.page-scrollbar__thumb:hover', '--gt-slug-floor')).toBe('0.45');
    expect(value('.page-scrollbar[data-held] .page-scrollbar__thumb', '--gt-slug-floor')).toBe('1');
  });

  it('shows a track only under the pointer or while held', () => {
    renderBar();
    expect(value('.page-scrollbar::before', 'opacity')).toBe('0');
    expect(value('.page-scrollbar:hover::before', 'opacity')).toBe('0.16');
    expect(value('.page-scrollbar[data-held]::before', 'opacity')).toBe('0.16');
  });

  it('sways with how far the bar has gone, never with time', () => {
    renderBar();
    expect(value('.page-slug', '--sway')).toBe('calc(var(--gt-bar-y) * 0.3)');
    for (const part of ['', '-end', '__lead', '__head', '__stalk', '__stem', '__eye']) {
      expect(value(`.page-slug${part}`, 'animation'), part).toBe('');
    }
  });

  it('only fades in, under the pointer or a drag, with reduced motion', () => {
    renderBar();
    expect(value('.page-scrollbar .page-slug-end .page-slug', 'transition', REDUCED)).toBe('none');
    expect(value('.page-slug-end', 'opacity', REDUCED)).toBe('0');
    expect(value('.page-scrollbar__thumb:hover .page-slug-end', 'opacity', REDUCED)).toBe('1');
    expect(value('.page-scrollbar[data-held] .page-slug-end', 'opacity', REDUCED)).toBe('1');
  });
});
