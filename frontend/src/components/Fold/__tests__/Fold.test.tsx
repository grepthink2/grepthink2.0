import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import '@/index.css';
import { Fold, FoldList, type FoldListProps } from '../Fold';

let motion: ReturnType<typeof stubMotion> | undefined;
afterEach(() => {
  motion?.restore();
  motion = undefined;
});

const fold = () => document.querySelector('.gt-fold');
const content = () => document.querySelector('.gt-fold__content');

describe('Fold', () => {
  it('without animations, is there and gone in the commit that says so', () => {
    const onLeft = vi.fn();
    const { rerender } = render(<Fold open onLeft={onLeft}>Words</Fold>);
    expect(screen.getByText('Words')).toBeInTheDocument();
    rerender(<Fold open={false} onLeft={onLeft}>Words</Fold>);
    expect(fold()).toBeNull();
    expect(onLeft).toHaveBeenCalledTimes(1);
    rerender(<Fold open onLeft={onLeft}>Words</Fold>);
    expect(fold()).not.toHaveClass('gt-fold--shut');
  });

  it('closed from the start, renders nothing and has not left', () => {
    const onLeft = vi.fn();
    render(<Fold open={false} onLeft={onLeft}>Words</Fold>);
    expect(fold()).toBeNull();
    expect(onLeft).not.toHaveBeenCalled();
  });

  describe('with animations', () => {
    beforeEach(() => {
      motion = stubMotion();
    });

    it('starting open does not play, unless it appears', async () => {
      const { unmount } = render(<Fold open>Words</Fold>);
      expect(fold()).not.toHaveAttribute('data-folding');
      unmount();
      render(<Fold open appear>Words</Fold>);
      expect(fold()).toHaveAttribute('data-folding');
      expect(fold()).not.toHaveClass('gt-fold--shut');
      await motion!.finish();
      expect(fold()).not.toHaveAttribute('data-folding');
    });

    it('opening after the first render plays, and clips only while it does', async () => {
      const { rerender } = render(<Fold open={false}>Words</Fold>);
      rerender(<Fold open>Words</Fold>);
      expect(fold()).toHaveAttribute('data-folding');
      await motion!.finish();
      expect(fold()).not.toHaveAttribute('data-folding');
      expect(cssRules('.gt-fold')[0].getPropertyValue('overflow')).toBe('');
      expect(cssRules('.gt-fold[data-folding]')[0].getPropertyValue('overflow')).toBe('clip');
    });

    it('comes from the shut state', () => {
      const classes: string[] = [];
      const observer = new MutationObserver((records) => classes.push(...records.map((r) => r.oldValue ?? '')));
      observer.observe(document.body, { attributes: true, attributeOldValue: true, attributeFilter: ['class'], subtree: true });
      render(<Fold open appear>Words</Fold>);
      classes.push(...observer.takeRecords().map((r) => r.oldValue ?? ''));
      observer.disconnect();
      expect(classes).toEqual(['gt-fold gt-fold--shut']);
    });

    it('while it leaves, is inert and shows its last children, and says once that it has left', async () => {
      const onLeft = vi.fn();
      const { rerender } = render(<Fold open onLeft={onLeft}>Last words</Fold>);
      rerender(<Fold open={false} onLeft={onLeft}>{null}</Fold>);
      expect(content()).toHaveAttribute('inert');
      expect(content()).toHaveTextContent('Last words');
      expect(fold()).toHaveClass('gt-fold--shut');
      expect(onLeft).not.toHaveBeenCalled();
      await motion!.finish();
      expect(fold()).toBeNull();
      rerender(<Fold open={false} onLeft={onLeft}>{null}</Fold>);
      expect(onLeft).toHaveBeenCalledTimes(1);
    });

    it('clips until it is out of the page, after its animation has ended too', () => {
      const { rerender } = render(<Fold open>Words</Fold>);
      rerender(<Fold open={false}>Words</Fold>);
      expect(fold()).toHaveClass('gt-fold--shut');
      expect(cssRules('.gt-fold--shut').some((rule) => rule.getPropertyValue('overflow') === 'clip')).toBe(true);
    });

    it('opened again as it leaves, turns round: the same element, whole again, and it has not left', async () => {
      const onLeft = vi.fn();
      const { rerender } = render(<Fold open onLeft={onLeft}>Words</Fold>);
      const el = fold();
      rerender(<Fold open={false} onLeft={onLeft}>Words</Fold>);
      rerender(<Fold open onLeft={onLeft}>Words</Fold>);
      expect(fold()).toBe(el);
      expect(el).not.toHaveClass('gt-fold--shut');
      expect(content()).not.toHaveAttribute('inert');
      await motion!.finish();
      expect(fold()).toBe(el);
      expect(el).not.toHaveAttribute('data-folding');
      expect(onLeft).not.toHaveBeenCalled();
    });

    it('brings a field that took focus into view once the row has its height', async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      const field = <input aria-label="Name" />;
      const { rerender } = render(<Fold open={false}>{field}</Fold>);
      rerender(<Fold open>{field}</Fold>);
      screen.getByRole('textbox').focus();
      expect(scroll).not.toHaveBeenCalled();
      await motion!.finish();
      expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    });
  });

  it('keeps its fade under reduced motion, and loses its height’s time', () => {
    render(<Fold open>Words</Fold>);
    for (const [selector, time] of [
      ['.gt-fold', 'calc(var(--gt-dur-base) * var(--gt-motion))'],
      ['.gt-fold__content', 'var(--gt-dur-base)'],
      ['.gt-fold--shut > .gt-fold__content', 'var(--gt-dur-fast)'],
    ]) {
      const [rule] = cssRules(selector, 'prefers-reduced-motion');
      expect(rule.getPropertyValue('transition-duration')).toBe(time);
      expect(rule.getPropertyPriority('transition-duration')).toBe('important');
    }
  });
});

type Item = { id: string; text?: string };
const list = (ids: string, props: Partial<FoldListProps<Item>> = {}) => (
  <FoldList
    items={ids.split('').map((id): Item => ({ id }))}
    itemKey={(item) => item.id}
    renderItem={(item) => <button type="button">{item.id}</button>}
    {...props}
  />
);
const rows = () => Array.from(document.querySelectorAll('.gt-fold'), (el) => el.textContent).join('');
const row = (id: string) => screen.getByText(id).closest('.gt-fold')!;

describe('FoldList', () => {
  it('without animations, shows its items as they are', () => {
    const { rerender } = render(list('abc', { className: 'list', itemClassName: 'item' }));
    expect(screen.getByRole('list')).toHaveClass('list');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(row('a')).toHaveClass('item');
    rerender(list('cad'));
    expect(rows()).toBe('cad');
    rerender(list(''));
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('is named by the heading it is given', () => {
    render(<><h3 id="day">Today</h3>{list('a', { 'aria-labelledby': 'day' })}</>);
    expect(screen.getByRole('list', { name: 'Today' })).toBeInTheDocument();
  });

  it('draws divs in a div', () => {
    render(list('a', { as: 'div' }));
    expect(row('a').tagName).toBe('DIV');
    expect(row('a').parentElement?.tagName).toBe('DIV');
  });

  it('shows an item’s new content', () => {
    const renderItem = (item: Item) => item.text;
    const { rerender } = render(list('', { items: [{ id: 'a', text: 'Old' }], renderItem }));
    rerender(list('', { items: [{ id: 'a', text: 'New' }], renderItem }));
    expect(rows()).toBe('New');
  });

  describe('with animations', () => {
    beforeEach(() => {
      motion = stubMotion();
    });

    it('does not play the items it starts with', () => {
      render(list('ab'));
      expect(document.querySelector('[data-folding]')).toBeNull();
    });

    it('keeps a removed item in its place until it has folded, and folds in an added one', async () => {
      const { rerender } = render(list('abc'));
      rerender(list('acd'));
      expect(rows()).toBe('abcd');
      expect(row('b')).toHaveClass('gt-fold--shut');
      expect(row('b').firstChild).toHaveAttribute('inert');
      expect(row('d')).toHaveAttribute('data-folding');
      expect(row('a')).not.toHaveAttribute('data-folding');
      await motion!.finish();
      expect(rows()).toBe('acd');
    });

    it('keeps the first item in its place too, and two in a row', async () => {
      const { rerender } = render(list('abcd'));
      rerender(list('d'));
      expect(rows()).toBe('abcd');
      await motion!.finish();
      expect(rows()).toBe('d');
    });

    it('swaps at once when resetKey changes, what was leaving too', () => {
      const { rerender } = render(list('abc', { resetKey: 'one' }));
      rerender(list('ab', { resetKey: 'one' }));
      expect(rows()).toBe('abc');
      rerender(list('bde', { resetKey: 'two' }));
      expect(rows()).toBe('bde');
      expect(document.querySelector('[data-folding]')).toBeNull();
    });

    it('an item that comes back while it leaves turns round, once and usable', async () => {
      const { rerender } = render(list('abc'));
      const b = row('b');
      rerender(list('ac'));
      rerender(list('abc'));
      rerender(list('ac'));
      rerender(list('abc'));
      expect(rows()).toBe('abc');
      expect(row('b')).toBe(b);
      await motion!.finish();
      expect(rows()).toBe('abc');
      expect(document.querySelector('[inert], .gt-fold--shut')).toBeNull();
    });

    it('swaps a change of hundreds of rows at once, and still folds the next one', () => {
      const many = Array.from({ length: 300 }, (_, i): Item => ({ id: `${i}` }));
      const { rerender } = render(list('', { items: many.slice(0, 5) }));
      rerender(list('', { items: many }));
      expect(document.querySelectorAll('.gt-fold')).toHaveLength(300);
      expect(document.querySelector('[data-folding]')).toBeNull();
      rerender(list('', { items: many.slice(1) }));
      expect(document.querySelectorAll('[data-folding]')).toHaveLength(1);
      rerender(list('', { items: many.slice(1, 4) }));
      expect(document.querySelectorAll('.gt-fold')).toHaveLength(3);
    });

    it('never shows the empty message beside an item', async () => {
      const empty = <p>None yet</p>;
      const { rerender } = render(list('', { empty }));
      expect(screen.getByText('None yet').closest('.gt-fold')).not.toHaveAttribute('data-folding');
      rerender(list('a', { empty }));
      expect(rows()).toBe('a');
      rerender(list('', { empty }));
      expect(rows()).toBe('a');
      await motion!.finish();
      expect(rows()).toBe('None yet');
      expect(fold()).toHaveAttribute('data-folding');
    });
  });
});
