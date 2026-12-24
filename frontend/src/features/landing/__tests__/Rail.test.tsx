import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import '../components/Header.scss';
import Rail from '../components/Rail';
import { SECTIONS } from '../landing.config';

const MARKS = [0, 0.2, 0.4, 0.6, 0.8, 0.9, 1];

const renderRail = ({ marks, current }: { marks: readonly number[]; current: number }) =>
  render(
    <MemoryRouter>
      <Rail sections={SECTIONS} marks={marks} current={current} />
    </MemoryRouter>,
  );

// jsdom's window is 1024px wide, where the rail is not displayed: its roles are there to `hidden` queries alone.
const hidden = { hidden: true };
const places = () => screen.getAllByRole('link', hidden).map((link) => Number(link.style.getPropertyValue('--at')));

describe('Rail', () => {
  it('is a second way to the sections, named for what it is', () => {
    renderRail({ marks: MARKS, current: 2 });
    const rail = screen.getByRole('navigation', hidden);
    expect(rail).toHaveAttribute('aria-label', 'On this page');
    expect(within(rail).getAllByRole('link', hidden).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Top', '/#top'],
      ['Observe', '/#observe'],
      ['Account', '/#account'],
      ['Build', '/#build'],
      ['Building with AI', '/#building-with-ai'],
      ['Run the course', '/#run-the-course'],
      ['Projects', '/#projects'],
    ]);
  });

  it('marks where the reader is and what they have passed', () => {
    renderRail({ marks: MARKS, current: 2 });
    const links = screen.getAllByRole('link', hidden);
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual([null, null, 'location', null, null, null, null]);
    expect(links.map((a) => a.hasAttribute('data-passed'))).toEqual([true, true, true, false, false, false, false]);
    expect(links[1].style.getPropertyValue('--at')).toBe('0.2');
    expect(places()).toEqual(MARKS);
  });

  it('spreads its marks evenly while nothing has been measured, so each can be reached', () => {
    renderRail({ marks: [], current: 0 });
    expect(places().map((place) => Number(place.toFixed(3)))).toEqual([0, 0.167, 0.333, 0.5, 0.667, 0.833, 1]);
  });

  it('keeps the slug out of the accessibility tree', () => {
    const { container } = renderRail({ marks: [], current: 0 });
    const slug = container.querySelector('.landing-rail__slug');
    expect(slug).toHaveAttribute('aria-hidden', 'true');
    expect(slug?.querySelector('svg')).toHaveAttribute('viewBox', '0 0 48 96');
    expect(cssRules('.landing-rail__slug')[0].getPropertyValue('pointer-events')).toBe('none');
    expect(screen.queryByRole('img', hidden)).toBeNull();
  });

  it('is out of the way of the keyboard where it is hidden', () => {
    renderRail({ marks: MARKS, current: 0 });
    expect(screen.queryAllByRole('link')).toEqual([]);
  });

  it('is hidden below 1280px, and loses its slug with reduced motion', () => {
    renderRail({ marks: [], current: 0 });
    expect(cssRules('.landing-rail', 'max-width: 1279px')[0].getPropertyValue('display')).toBe('none');
    expect(cssRules('.landing-rail__slug', 'prefers-reduced-motion')[0].getPropertyValue('display')).toBe('none');
  });

  it('leaves the slug clear of the header at the top of the page, however short the window', () => {
    renderRail({ marks: [], current: 0 });
    const px = (selector: string, property: string) => parseFloat(cssRules(selector)[0].getPropertyValue(property));
    const header = 2 * px('.landing-header__inner', 'padding-top') + px('.landing-header__logo img', 'height');
    const highest = /^max\((\d+)px,/.exec(cssRules('.landing-rail')[0].getPropertyValue('top'))?.[1];
    expect(header).toBe(76);
    // The slug hangs above the start of the line.
    expect(px('.landing-rail__slug', 'top')).toBe(-48);
    expect(Number(highest) + px('.landing-rail__slug', 'top')).toBeGreaterThan(header);
  });

  it('moves by transform alone', () => {
    renderRail({ marks: [], current: 0 });
    expect(cssRules('.landing-rail__fill')[0].getPropertyValue('transform')).toBe('scaleY(var(--gt-rail-progress))');
    expect(cssRules('.landing-rail__fill')[0].getPropertyValue('transition')).toBe('');
    expect(cssRules('.landing-rail__slug')[0].getPropertyValue('transform')).toBe('translateY(var(--gt-rail-y))');
    expect(cssRules('.landing-rail__slug')[0].getPropertyValue('transition')).toBe('');
  });

  it('gives each mark a 24px target, and shows its name to a pointer and to the keyboard', () => {
    renderRail({ marks: MARKS, current: 0 });
    const [mark] = cssRules('.landing-rail__mark');
    expect([mark.getPropertyValue('width'), mark.getPropertyValue('height')]).toEqual(['24px', '24px']);
    expect(cssRules('.landing-rail__label')[0].getPropertyValue('opacity')).toBe('0');
    expect(cssRules('.landing-rail__label')[0].getPropertyValue('background')).toBe('var(--gt-surface)');
    for (const state of [':hover', ':focus-visible']) {
      expect(cssRules(`.landing-rail__mark${state} .landing-rail__label`)[0].getPropertyValue('opacity')).toBe('1');
    }
  });
});
