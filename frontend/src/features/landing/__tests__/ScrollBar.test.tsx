import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import ScrollBar from '../components/ScrollBar';
import { stubMedia } from './stubMedia';

const REDUCED = '(prefers-reduced-motion: reduce)';
const FRAME = 16; // the fake clock's

// A window 800px tall on a document of 6400px: it scrolls 5600px, and the bar is 100px of an 800px track.
const layout = { viewport: 800, content: 6400, scrollY: 0, width: 1200, room: 15 };
let resized: Array<() => void> = [];
const html = document.documentElement;

beforeEach(() => {
  Object.assign(layout, { viewport: 800, content: 6400, scrollY: 0, width: 1200, room: 15 });
  resized = [];
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'],
  });
  vi.stubGlobal('innerWidth', layout.width);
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
  vi.spyOn(html, 'clientWidth', 'get').mockImplementation(() => layout.width - layout.room);
  vi.spyOn(html, 'scrollHeight', 'get').mockImplementation(() => layout.content);
  vi.stubGlobal('scrollTo', vi.fn(({ top }: { top: number }) => scrollTo(top)));
  Element.prototype.setPointerCapture = vi.fn();
});

afterEach(() => {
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

function renderBar() {
  const view = render(<ScrollBar />);
  const bar = view.container.querySelector<HTMLElement>('.landing-scrollbar')!;
  const read = (name: string) => Number(bar.style.getPropertyValue(`--gt-bar-${name}`));
  return { ...view, bar, shape: () => ({ y: read('y'), length: read('length'), thick: read('thick'), speed: read('speed') }) };
}
const REST = { length: 100, thick: 6, speed: 0 };
const press = (bar: HTMLElement, clientY: number, more = {}) =>
  fireEvent.pointerDown(bar, { button: 0, isPrimary: true, pointerId: 1, clientY, ...more });
const move = (bar: HTMLElement, clientY: number) => fireEvent.pointerMove(bar, { pointerId: 1, clientY });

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
    expect(bar).not.toBeVisible();
    layout.content = 1600;
    act(() => resized.forEach((callback) => callback()));
    expect(bar).toBeVisible();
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
    expect(vi.getTimerCount()).toBe(1);
    frames(60);
    expect(shape().speed).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('never leaves rest with reduced motion, and takes one frame a scroll', () => {
    stubMedia({ [REDUCED]: true });
    const { bar, shape } = renderBar();
    scrollAt(3000, 20);
    expect(shape()).toEqual({ y: expect.any(Number), ...REST });
    expect(shape().y).toBeCloseTo((layout.scrollY / 5600) * 700, 1);
    expect(bar.dataset.direction).toBe('down');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('goes to rest at once when reduced motion is switched on', () => {
    const media = stubMedia({ [REDUCED]: false });
    const { shape } = renderBar();
    scrollAt(3000, 20);
    expect(shape().speed).toBeGreaterThan(0.5);
    act(() => media.set(REDUCED, true));
    expect(shape()).toEqual({ y: expect.any(Number), ...REST });
    expect(vi.getTimerCount()).toBe(0);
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
    expect(vi.getTimerCount()).toBe(0);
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

describe("the browser's own bar", () => {
  it('is invisible and keeps its room while this one is there', () => {
    const { unmount } = renderBar();
    expect(html).toHaveClass('landing-own-scrollbar');
    expect(html.style.getPropertyValue('--gt-bar-room')).toBe('15px');
    unmount();
    expect(html).not.toHaveClass('landing-own-scrollbar');
    expect(html.style.getPropertyValue('--gt-bar-room')).toBe('');
  });

  it('takes no room where it overlays the page', () => {
    layout.room = 0;
    renderBar();
    expect(html.style.getPropertyValue('--gt-bar-room')).toBe('0px');
    expect(html).toHaveClass('landing-own-scrollbar--overlaid');
    const [gone] = cssRules('html.landing-own-scrollbar--overlaid::-webkit-scrollbar', 'screen and (forced-colors: none)');
    expect(gone.getPropertyValue('display')).toBe('none');
  });

  it('keeps the room of a bar that takes some, and has the browser make its bar again each way', () => {
    // Safari reads the rules for the page's bar only when it makes one.
    const seen: string[] = [];
    const height = vi.spyOn(html, 'offsetHeight', 'get').mockImplementation(() => {
      seen.push(`${html.style.overflow}|${html.classList.contains('landing-own-scrollbar')}`);
      return 0;
    });
    const { unmount } = renderBar();
    expect(html).not.toHaveClass('landing-own-scrollbar--overlaid');
    expect(seen).toEqual(['hidden|true']);
    expect(html.style.overflow).toBe('');
    unmount();
    expect(seen).toEqual(['hidden|true', 'hidden|false']);
    expect(html.style.overflow).toBe('');
    expect(html.className).toBe('');
    height.mockRestore();
  });

  it('is hidden on a screen only, and one way for each browser', () => {
    renderBar();
    const [bar] = cssRules('html.landing-own-scrollbar::-webkit-scrollbar', 'screen and (forced-colors: none)');
    expect(bar.getPropertyValue('width')).toBe('var(--gt-bar-room)');
    const css = Array.from(document.querySelectorAll('style'), (el) => el.textContent).join('\n');
    expect(css).toMatch(/@supports not selector\(::-webkit-scrollbar\)\s*{\s*html\.landing-own-scrollbar\s*{\s*scrollbar-color: transparent transparent/);
    // The property is inherited, so the body hands every other scroller, a dialog's among them, its own bar back.
    expect(css).toMatch(/html\.landing-own-scrollbar body\s*{\s*scrollbar-color: auto/);
    expect(css.match(/scrollbar-color/g)).toHaveLength(2);
  });

  it('comes back in print and in forced colours, where this one is not drawn', () => {
    renderBar();
    expect(cssRules('.landing-scrollbar', 'print')[0].getPropertyValue('display')).toBe('none');
    expect(cssRules('.landing-scrollbar', 'forced-colors: active')[0].getPropertyValue('display')).toBe('none');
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
    const [head] = cssRules('.landing-scrollbar__head');
    expect(head.getPropertyValue('transform')).toContain('--gt-bar-length');
    expect(head.getPropertyValue('z-index')).toBe('-1');
    expect(cssRules('.landing-scrollbar[data-direction=up] .landing-scrollbar__head')[0].getPropertyValue('transform')).toBe('none');
  });

  it('moves by transform alone, with no easing of its own', () => {
    renderBar();
    for (const part of ['__thumb', '__thumb::before', '__thumb::after', '__body', '__head']) {
      const all = (property: string) =>
        cssRules(`.landing-scrollbar${part}`)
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
  const out = '.landing-scrollbar[data-direction=down] .landing-slug-end--bottom .landing-slug';
  const outUp = '.landing-scrollbar[data-direction=up] .landing-slug-end--top .landing-slug';
  const value = (selector: string, property: string, condition?: string) =>
    cssRules(selector, condition)
      .map((rule) => rule.getPropertyValue(property))
      .join('');

  it('has a head with two eye stalks at each end of the bar', () => {
    const { bar } = renderBar();
    const ends = bar.querySelectorAll('.landing-scrollbar__head > .landing-slug-end');
    expect(Array.from(ends, (end) => end.className)).toEqual([
      'landing-slug-end landing-slug-end--top',
      'landing-slug-end landing-slug-end--bottom',
    ]);
    for (const end of ends) {
      expect(end.querySelectorAll('.landing-slug__head')).toHaveLength(1);
      expect(end.querySelectorAll('.landing-slug__stalk')).toHaveLength(2);
      expect(end.querySelectorAll('.landing-slug__stalk > .landing-slug__stem + .landing-slug__eye')).toHaveLength(2);
    }
  });

  it('lets out only the head at the end that leads, after the other has gone in', () => {
    renderBar();
    expect(value('.landing-slug', '--gt-slug-gate')).toBe('0');
    expect(value('.landing-slug', 'transition')).toBe('--gt-slug-gate var(--gt-dur-fast) var(--gt-ease-leave)');
    for (const selector of [out, outUp]) {
      expect(value(selector, '--gt-slug-gate'), selector).toBe('1');
      expect(value(selector, 'transition'), selector).toBe(
        '--gt-slug-gate var(--gt-dur-base) var(--gt-ease-settle) var(--gt-dur-fast)',
      );
    }
    // Each stays with its own end of the bar, whichever end the head's point is at.
    expect(value('.landing-scrollbar[data-direction=down] .landing-slug-end--top', 'transform')).toContain('--gt-bar-length) * -1px');
    expect(value('.landing-scrollbar[data-direction=up] .landing-slug-end--bottom', 'transform')).toContain('--gt-bar-length) * 1px');
  });

  it('comes out with the speed, and no further than the gate and the pointer allow', () => {
    renderBar();
    const head = value('.landing-slug', '--head-out');
    expect(head).toContain('var(--gt-bar-speed) * 20');
    expect(head).toContain('var(--gt-slug-floor)');
    expect(head).toMatch(/^min\(.*var\(--gt-slug-gate\)\)$/);
    expect(value('.landing-slug', '--stalk-out')).toContain('(var(--gt-bar-speed) - 0.02) * 12.5');
    expect(value('.landing-slug__lead', 'transform')).toBe('translateY(calc(var(--head-out) * 10.5px))');
    // Not drawn while it is tucked under the bar.
    expect(value('.landing-slug__head', 'opacity')).toBe('clamp(0, var(--head-out) * 6, 1)');
  });

  it('is gold, outlined and stalked in the blue of the mark', () => {
    renderBar();
    expect(value('.landing-slug__head', 'background')).toBe('var(--gt-gold)');
    expect(value('.landing-slug__head', 'box-shadow')).toContain('var(--gt-ucsc-blue)');
    expect(value('.landing-slug__stem', 'background')).toBe('var(--gt-ucsc-blue)');
    expect(value('.landing-slug__stem', 'box-shadow')).toContain('var(--gt-gold)');
  });

  it('holds its head part of the way out under the pointer, and all of it while held', () => {
    renderBar();
    expect(value('.landing-scrollbar__thumb', '--gt-slug-floor')).toBe('0');
    expect(value('.landing-scrollbar__thumb:hover', '--gt-slug-floor')).toBe('0.45');
    expect(value('.landing-scrollbar[data-held] .landing-scrollbar__thumb', '--gt-slug-floor')).toBe('1');
  });

  it('shows a track only under the pointer or while held', () => {
    renderBar();
    expect(value('.landing-scrollbar::before', 'opacity')).toBe('0');
    expect(value('.landing-scrollbar:hover::before', 'opacity')).toBe('0.16');
    expect(value('.landing-scrollbar[data-held]::before', 'opacity')).toBe('0.16');
  });

  it('sways with how far the bar has gone, never with time', () => {
    renderBar();
    expect(value('.landing-slug', '--sway')).toBe('calc(var(--gt-bar-y) * 0.3)');
    for (const part of ['', '-end', '__lead', '__head', '__stalk', '__stem', '__eye']) {
      expect(value(`.landing-slug${part}`, 'animation'), part).toBe('');
    }
  });

  it('only fades in, under the pointer or a drag, with reduced motion', () => {
    renderBar();
    expect(value('.landing-scrollbar .landing-slug-end .landing-slug', 'transition', REDUCED)).toBe('none');
    expect(value('.landing-slug-end', 'opacity', REDUCED)).toBe('0');
    expect(value('.landing-scrollbar__thumb:hover .landing-slug-end', 'opacity', REDUCED)).toBe('1');
    expect(value('.landing-scrollbar[data-held] .landing-slug-end', 'opacity', REDUCED)).toBe('1');
  });
});
