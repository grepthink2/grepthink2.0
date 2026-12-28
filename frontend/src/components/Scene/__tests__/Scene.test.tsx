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
  });

  it('is a container its contents can take a narrow form by', () => {
    render(<Scene>{button}</Scene>);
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
});
