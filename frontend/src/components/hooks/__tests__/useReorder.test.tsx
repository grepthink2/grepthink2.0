import { useRef } from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import { useReorder } from '../useReorder';

const ROW = 40;
/** Where the root is in the window, and how far each element is from its place, as a glide under way has it. */
let scrolled = 0;
let offset: Record<string, number> = {};
/** The one with no box. */
let hidden = '';

interface Props {
  columns: string[];
  moved?: string | null;
  resetKey?: string;
  inert?: string;
  shown?: boolean;
}
function Board({ columns, moved, resetKey, inert, shown = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useReorder(ref, { order: columns.join('|'), moved, resetKey });
  if (!shown) return null;
  return (
    <div ref={ref} data-testid="root">
      {columns.map((ids, i) => (
        <ul key={i}>
          {ids.split('').map((id) => (
            // An attribute, not a prop: React 18 does not know `inert`.
            <li key={id} ref={(el) => { el?.toggleAttribute('inert', id === inert); }}><div data-reorder-id={id}>{id}</div></li>
          ))}
        </ul>
      ))}
    </div>
  );
}

let motion: ReturnType<typeof stubMotion>;
let measured: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  motion = stubMotion();
  scrolled = 0;
  offset = {};
  hidden = '';
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (this.textContent === hidden ? [] : [{}]) as unknown as DOMRectList;
  });
  measured = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const id = this.dataset.reorderId;
    if (!id) return { left: 0, top: -scrolled } as DOMRect;
    const item = this.parentElement!;
    const list = item.parentElement!;
    const top = Array.from(list.children).indexOf(item) * ROW - scrolled + (offset[id] ?? 0);
    const left = Array.from(list.parentElement!.children).indexOf(list) * 200;
    return { left, top, bottom: top + ROW } as DOMRect;
  });
});
afterEach(() => {
  motion.restore();
  vi.restoreAllMocks();
});

const plays = () => Object.fromEntries(motion.played.map(({ el, frames }) => [el.textContent, frames[0]?.translate]));
const timing = (id: string) => motion.played.filter(({ el }) => el.textContent === id).at(-1)?.timing;

describe('useReorder', () => {
  it('glides the neighbours from their old places, and settles the moved one last, ringed until it rests', async () => {
    const { rerender } = render(<Board columns={['abcd']} />);
    rerender(<Board columns={['bcad']} moved="a" />);
    expect(plays()).toEqual({ a: '0px -80px', b: '0px 40px', c: '0px 40px' });
    expect(timing('b')).toEqual({ duration: 320, easing: 'cubic-bezier(.4, 0, .2, 1)' });
    expect(timing('a')).toEqual({ duration: 400, delay: 60, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
    expect(screen.getByText('a')).toHaveClass('gt-moved');
    expect(screen.getByText('b')).not.toHaveClass('gt-moved');
    await motion.finish();
    expect(screen.getByText('a')).not.toHaveClass('gt-moved');
  });

  it('glides between columns', () => {
    const { rerender } = render(<Board columns={['ab', 'c']} />);
    rerender(<Board columns={['b', 'ac']} moved="a" />);
    expect(plays()).toEqual({ a: '-200px 0px', b: '0px 40px', c: '0px -40px' });
  });

  it('without a moved one, rings nothing', () => {
    const { rerender } = render(<Board columns={['ab']} />);
    rerender(<Board columns={['ba']} />);
    expect(timing('a')).toEqual(timing('b'));
    expect(document.querySelector('.gt-moved')).toBeNull();
  });

  it('starts an element that moves again mid-glide from where it is', async () => {
    // A glide that is cancelled takes its offset with it.
    const stubbed = Element.prototype.animate;
    Element.prototype.animate = function animate(...args) {
      const animation = stubbed.apply(this, args);
      const cancel = animation.cancel.bind(animation);
      animation.cancel = () => {
        offset = {};
        cancel();
      };
      return animation;
    };
    const { rerender } = render(<Board columns={['ab']} />);
    rerender(<Board columns={['ba']} moved="a" />);
    motion.played.length = 0;
    offset = { a: -30, b: 25 };
    rerender(<Board columns={['ab']} moved="b" />);
    expect(plays()).toEqual({ a: '0px 10px', b: '0px -15px' });
    expect(screen.getByText('a')).not.toHaveClass('gt-moved');
    // The end of the first glide is not the end of the second.
    await Promise.resolve();
    expect(screen.getByText('b')).toHaveClass('gt-moved');
  });

  it('plays nothing for an id with no old place, an unchanged order, or a new resetKey', () => {
    const { rerender } = render(<Board columns={['ab']} />);
    rerender(<Board columns={['ab']} moved="a" />);
    expect(motion.played).toEqual([]);
    rerender(<Board columns={['abc']} moved="c" />);
    expect(motion.played).toEqual([]);
    rerender(<Board columns={['cba']} resetKey="sorted" />);
    expect(motion.played).toEqual([]);
  });

  it('does not take a scroll for a move', () => {
    const { rerender } = render(<Board columns={['abc']} />);
    scrolled = 30;
    rerender(<Board columns={['bac']} />);
    expect(plays()).toEqual({ a: '0px -40px', b: '0px 40px' });
  });

  it('leaves out a row on its way out', () => {
    const { rerender } = render(<Board columns={['abc']} inert="a" />);
    rerender(<Board columns={['bca']} inert="a" />);
    expect(Object.keys(plays())).toEqual(['b', 'c']);
  });

  it('leaves out what is not drawn, before or after', () => {
    hidden = 'a';
    const { rerender } = render(<Board columns={['abc']} />);
    rerender(<Board columns={['bca']} />);
    expect(Object.keys(plays())).toEqual(['b', 'c']);
    motion.played.length = 0;
    hidden = 'b';
    rerender(<Board columns={['abc']} />);
    expect(Object.keys(plays())).toEqual(['a', 'c']);
  });

  it('starts afresh for a list that was not there', () => {
    const { rerender } = render(<Board columns={['ab']} shown={false} />);
    rerender(<Board columns={['ba']} />);
    rerender(<Board columns={['ab']} shown={false} />);
    expect(motion.played).toEqual([]);
  });

  it('under reduced motion, takes the places at once and keeps the ring for the same time', async () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    const { rerender } = render(<Board columns={['ab']} />);
    rerender(<Board columns={['ba']} moved="a" />);
    expect(motion.played.map(({ el, frames }) => [el.textContent, frames])).toEqual([['a', []]]);
    expect(timing('a')).toMatchObject({ duration: 400, delay: 60 });
    expect(screen.getByText('a')).toHaveClass('gt-moved');
    await motion.finish();
    expect(screen.getByText('a')).not.toHaveClass('gt-moved');
  });

  it('measures nothing until the order changes, and then only what is near the window', () => {
    const ids = Array.from({ length: 300 }, (_, i) => String.fromCodePoint(0x4e00 + i));
    const { rerender } = render(<Board columns={[ids.join('')]} />);
    rerender(<Board columns={[ids.join('')]} />);
    expect(measured).not.toHaveBeenCalled();
    rerender(<Board columns={[[ids[1], ids[0], ...ids.slice(2)].join('')]} />);
    expect(Object.keys(plays())).toHaveLength(2);
    expect(measured.mock.calls.length).toBeLessThan(100);
  });

  it('does nothing where there are no animations', () => {
    motion.restore();
    const { rerender } = render(<Board columns={['ab']} />);
    rerender(<Board columns={['ba']} moved="a" />);
    expect(measured).not.toHaveBeenCalled();
    expect(document.querySelector('.gt-moved')).toBeNull();
    motion = stubMotion();
  });

  describe('of a sort', () => {
    function Sorted({ ids, sort }: { ids: string; sort: string }) {
      const ref = useRef<HTMLDivElement>(null);
      useReorder(ref, { order: sort, sorted: true });
      return <div ref={ref}><ul>{ids.split('').map((id) => <li key={id}><div data-reorder-id={id}>{id}</div></li>)}</ul></div>;
    }
    const all = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const flipped = all.split('').reverse().join('');

    it('glides what has both places in the window, and fades in what comes into it', () => {
      const { rerender } = render(<Sorted ids="abc" sort="name asc" />);
      rerender(<Sorted ids="cbax" sort="name desc" />);
      expect(plays()).toEqual({ a: '0px -80px', c: '0px 80px', x: undefined });
      expect(timing('a')).toEqual({ duration: 320, easing: 'cubic-bezier(.4, 0, .2, 1)' });
      expect(motion.played.find(({ el }) => el.textContent === 'x')?.frames).toEqual([{ offset: 0, opacity: 0 }]);
      expect(timing('x')).toEqual({ duration: 160, easing: 'linear' });
      expect(document.querySelector('.gt-moved')).toBeNull();
    });

    it('sends nothing across the window to a place out of it', () => {
      const { rerender } = render(<Sorted ids={all} sort="name asc" />);
      rerender(<Sorted ids={flipped} sort="name desc" />);
      // The window is 768px tall in jsdom, with 100px around it: 22 rows of 52, none of them there before.
      expect(motion.played.map(({ el }) => el.textContent).join('')).toBe(flipped.slice(0, motion.played.length));
      expect(motion.played.every(({ frames }) => frames[0].translate === undefined)).toBe(true);
    });

    it('moves nothing for a filter or a page, nor under reduced motion', () => {
      const { rerender } = render(<Sorted ids="abc" sort="name asc" />);
      rerender(<Sorted ids="cb" sort="name asc" />);
      expect(motion.played).toEqual([]);
      motion.restore();
      motion = stubMotion({ reduced: true });
      rerender(<Sorted ids="xbc" sort="name desc" />);
      expect(motion.played).toEqual([]);
    });
  });
});
