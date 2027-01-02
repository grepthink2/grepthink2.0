import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { cssRules } from '@/test/cssRules';
import { Scene } from '../Scene';

const MARK = { target: '[data-spot]', tag: 'Press' };
const button = <button type="button" data-spot="">Start</button>;
const stage = () => document.querySelector('.gt-scene__stage')!;
const world = () => document.querySelector('.gt-scene__world')!;

describe('Scene', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is a figure whose caption says it is a picture of the place', () => {
    render(<Scene place="Assignments" className="x">{button}</Scene>);
    const figure = screen.getByRole('figure');
    expect(figure).toHaveClass('gt-scene', 'x');
    expect(figure.querySelector('figcaption')).toHaveTextContent('Picture of Assignments');
    expect(screen.getByText('Picture of')).toHaveClass('gt-visually-hidden');
  });

  it('has no caption without a place', () => {
    const { container } = render(<Scene>{button}</Scene>);
    expect(container.querySelector('figcaption')).toBeNull();
  });

  it('keeps its contents from assistive technology, focus and the pointer, and not its caption', () => {
    render(<Scene place="Assignments" spotlight={MARK}>{button}</Scene>);
    expect(stage()).toHaveAttribute('inert');
    expect(stage()).toHaveAttribute('aria-hidden', 'true');
    expect(stage()).toContainElement(screen.getByText('Start'));
    expect(stage()).not.toContainElement(screen.getByText('Assignments'));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(cssRules('.gt-scene__stage')[0].getPropertyValue('pointer-events')).toBe('none');
  });

  it('holds the contents still', () => {
    render(<Scene>{button}</Scene>);
    for (const part of ['*', '::before', '::after']) {
      const [rule] = cssRules(`.gt-scene__contents ${part}`);
      expect(rule.getPropertyValue('animation')).toBe('none');
      expect(rule.getPropertyPriority('animation')).toBe('important');
      expect(rule.getPropertyValue('transition')).toBe('none');
      expect(rule.getPropertyPriority('transition')).toBe('important');
    }
  });

  it('keeps the chosen end of tall contents in the frame, the middle unless told', () => {
    const { rerender } = render(<Scene>{button}</Scene>);
    const contents = document.querySelector('.gt-scene__contents');
    expect(contents).toHaveClass('gt-scene__contents--center');
    rerender(<Scene anchor="bottom">{button}</Scene>);
    expect(contents).toHaveClass('gt-scene__contents--bottom');
    const alignOf = (selector: string) => cssRules(selector)[0].getPropertyValue('align-items');
    expect(alignOf('.gt-scene__world')).toBe('center');
    expect(alignOf('.gt-scene__world:has(> .gt-scene__contents--top)')).toBe('flex-start');
    expect(alignOf('.gt-scene__world:has(> .gt-scene__contents--bottom)')).toBe('flex-end');
  });

  it('is one height whatever is in it, and a little less on a phone', () => {
    render(<Scene>{button}</Scene>);
    expect(cssRules('.gt-scene__stage')[0].getPropertyValue('height')).toBe('var(--gt-scene-height)');
    expect(cssRules('.gt-scene')[0].getPropertyValue('--gt-scene-height')).toBe('304px');
    expect(cssRules('.gt-scene', 'max-width: 767px')[0].getPropertyValue('--gt-scene-height')).toBe('288px');
  });

  it('keeps what its contents raise under the mark', () => {
    render(<Scene spotlight={MARK}>{button}</Scene>);
    expect(cssRules('.gt-scene__contents')[0].getPropertyValue('isolation')).toBe('isolate');
  });

  it('is a container its contents can take a narrow form by', () => {
    render(<Scene>{button}</Scene>);
    expect(cssRules('.gt-scene')[0].cssText).toMatch(/container: gt-scene ?\/ ?inline-size/);
    expect(cssRules('.gt-scene__contents', 'max-width: 440px')).toHaveLength(1);
  });

  it('renders one spotlight when it is given one', () => {
    const { rerender } = render(<Scene>{button}</Scene>);
    expect(document.querySelector('.gt-spotlight')).toBeNull();
    rerender(<Scene spotlight={MARK}>{button}</Scene>);
    expect(document.querySelectorAll('.gt-spotlight')).toHaveLength(1);
    expect(document.querySelector('.gt-spotlight')).not.toHaveClass('gt-spotlight--still');
  });

  it('settles new contents from the side the reader went to, in the same frame', () => {
    const { rerender } = render(<Scene sceneKey="a" spotlight={MARK}>{button}</Scene>);
    const frame = stage();
    const first = world();
    expect(first.className).toBe('gt-scene__world');
    rerender(<Scene sceneKey="b" turn="next" spotlight={MARK}>{button}</Scene>);
    expect(stage()).toBe(frame);
    expect(world()).not.toBe(first);
    expect(world()).toHaveClass('gt-scene__world--next');
    rerender(<Scene sceneKey="a" turn="back" spotlight={MARK}>{button}</Scene>);
    expect(world()).toHaveClass('gt-scene__world--back');
    // The fade keeps its time under reduced motion; --gt-motion takes the travel.
    expect(cssRules('.gt-scene__world--next', 'prefers-reduced-motion')[0].getPropertyPriority('animation-duration')).toBe('important');
  });

  it('does not arrive when still, nor does its spotlight', () => {
    render(<Scene still sceneKey="b" turn="next" spotlight={MARK}>{button}</Scene>);
    expect(world().className).toBe('gt-scene__world');
    expect(document.querySelector('.gt-spotlight')).toHaveClass('gt-spotlight--still');
  });

  it('lets the spotlight alone be still', () => {
    render(<Scene turn="next" spotlight={{ ...MARK, still: true }}>{button}</Scene>);
    expect(world()).toHaveClass('gt-scene__world--next');
    expect(document.querySelector('.gt-spotlight')).toHaveClass('gt-spotlight--still');
  });

  it('measures the control again when only its contents change', () => {
    let left = 20;
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(480);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(304);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return (this.hasAttribute('data-spot') ? { left, top: 40, width: 90, height: 40 } : { left: 0, top: 0, width: 480, height: 304 }) as DOMRect;
    });
    const ringLeft = () => document.querySelector<HTMLElement>('.gt-spotlight__ring')!.style.left;
    const { rerender } = render(<Scene spotlight={MARK}>{button}</Scene>);
    expect(ringLeft()).toBe('16px');
    left = 200;
    rerender(<Scene spotlight={MARK}><p>First</p>{button}</Scene>);
    expect(ringLeft()).toBe('196px');
  });
});
