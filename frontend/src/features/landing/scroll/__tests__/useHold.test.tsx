import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useHold } from '../useHold';

// A window 800px tall, and a section that holds for 800px more.
const WINDOW = 800;
let y = 0;
let height = 2 * WINDOW;
let frames: FrameRequestCallback[] = [];

function Held({ held = true }: { held?: boolean }) {
  const section = useRef<HTMLElement>(null);
  const past = useHold(section, held);
  return (
    <section ref={section}>
      <output>{past ? 'past' : 'before'}</output>
    </section>
  );
}

const answer = () => screen.getByRole('status').textContent;
const runFrame = () => act(() => frames.splice(0).forEach((frame) => frame(0)));
const scrollTo = (next: number) => {
  y = next;
  window.dispatchEvent(new Event('scroll'));
  runFrame();
};

beforeEach(() => {
  y = 0;
  height = 2 * WINDOW;
  frames = [];
  vi.stubGlobal('innerHeight', WINDOW);
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', () => void frames.splice(0));
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top: -y, height }) as DOMRect);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('changes its answer at the half of the hold, and back', () => {
  render(<Held />);
  expect(answer()).toBe('before');
  scrollTo(399);
  expect(answer()).toBe('before');
  scrollTo(400);
  expect(answer()).toBe('past');
  scrollTo(5000); // far below the section
  expect(answer()).toBe('past');
  scrollTo(399);
  expect(answer()).toBe('before');
});

it('is right before any scroll event', () => {
  y = 700;
  render(<Held />);
  expect(answer()).toBe('past');
});

it('looks again when the window changes size', () => {
  render(<Held />);
  scrollTo(400);
  height = 2000;
  window.dispatchEvent(new Event('resize'));
  runFrame();
  expect(answer()).toBe('before');
});

it('has no half where the section is no taller than the window', () => {
  height = WINDOW;
  render(<Held />);
  scrollTo(300);
  expect(answer()).toBe('before');
});

it('listens once, passively, and takes one frame for any number of events', () => {
  const listen = vi.spyOn(window, 'addEventListener');
  render(<Held />);
  expect(listen.mock.calls.filter(([type]) => type === 'scroll')).toEqual([['scroll', expect.any(Function), { passive: true }]]);
  for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('scroll'));
  expect(frames).toHaveLength(1);
});

it('listens to nothing while the hold is off, and keeps its last answer', () => {
  const { rerender, unmount } = render(<Held />);
  scrollTo(400);
  window.dispatchEvent(new Event('scroll'));
  rerender(<Held held={false} />);
  expect(frames).toHaveLength(0); // the frame it was waiting for went too
  scrollTo(0);
  expect(answer()).toBe('past');
  rerender(<Held />);
  expect(answer()).toBe('before');
  unmount();
  window.dispatchEvent(new Event('scroll'));
  expect(frames).toHaveLength(0);
});

it('goes to the top of the section when the hold ends with the reader inside it', () => {
  const moved = vi.fn();
  vi.stubGlobal('scrollTo', moved);
  vi.stubGlobal('scrollY', 600);
  const { rerender } = render(<Held />);
  scrollTo(600);
  rerender(<Held held={false} />);
  expect(moved).toHaveBeenCalledExactlyOnceWith(0, 0);
});

it('leaves the page where it is when the hold ends with the reader above or below it', () => {
  const moved = vi.fn();
  vi.stubGlobal('scrollTo', moved);
  const { rerender } = render(<Held />);
  rerender(<Held held={false} />);
  rerender(<Held />);
  scrollTo(5000);
  rerender(<Held held={false} />);
  expect(moved).not.toHaveBeenCalled();
});
