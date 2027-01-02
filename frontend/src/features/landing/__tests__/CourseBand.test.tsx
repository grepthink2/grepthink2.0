import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import CourseBand from '../components/CourseBand';

describe('CourseBand', () => {
  it('lists six things a course needs and ends on the two actions', () => {
    render(<MemoryRouter><CourseBand /></MemoryRouter>);
    const band = screen.getByRole('region', { name: 'Everything else a project course needs' });
    expect(band).toHaveAttribute('id', 'run-the-course');
    expect(within(band).getAllByRole('listitem').map((li) => li.querySelector('h3')?.textContent)).toEqual([
      'Rosters', 'Team placement', 'TA meetings', 'Office hours and schedule', 'Final reviews', 'Messages',
    ]);
    expect(within(band).getByText('Give each team a second reviewer. Both TAs score the team and write notes.')).toBeInTheDocument();
    expect(within(band).getByRole('link', { name: 'Start a class' })).toHaveAttribute('href', '/instructorsignup');
    expect(within(band).getByRole('link', { name: 'Talk to us' })).toHaveAttribute('href', '/contact');
  });

  it('has no line at either end: the grounds beside it go into its green', () => {
    render(<MemoryRouter><CourseBand /></MemoryRouter>);
    const [band] = cssRules('.course-band');
    const [above, below, ...rest] = band.getPropertyValue('background-image').split(/, (?=linear-gradient|radial-gradient|none)/);
    // The tinted band above, at full strength where the two meet and gone where the fade ends.
    expect(above).toMatch(/^linear-gradient\(rgb\(248, 250, 249\) 0%, .*, rgba\(\d+, \d+, \d+, 0\) 100%\)$/);
    // The white band below, the other way up.
    expect(below).toMatch(/^linear-gradient\(to top, white 0%, .*, rgba\(\d+, \d+, \d+, 0\) 100%\)$/);
    // Each thins out in steps that only ever go down.
    for (const edge of [above, below]) {
      const shares = Array.from(edge.matchAll(/rgba\(\d+, \d+, \d+, ([\d.]+)\)/g), (stop) => Number(stop[1]));
      expect(shares.length).toBeGreaterThan(5);
      expect(shares).toEqual([...shares].sort((a, b) => b - a));
    }
    expect(rest).toEqual(['none']); // the flat green, with no glow by the title
    expect(band.getPropertyValue('background-position')).toMatch(/^center top, center bottom,/);
    expect(band.getPropertyValue('background-size')).toMatch(/^100% clamp\(80px, 12vw, 160px\), 100% clamp\(80px, 12vw, 160px\),/);
    expect(band.getPropertyValue('background-repeat')).toMatch(/^no-repeat, no-repeat,/);
    expect(band.getPropertyValue('background-color')).toBe('rgb(15, 42, 32)');
    // The dark ground stops 3px short of both ends, where a band that starts part-way through a pixel would show it.
    expect(band.getPropertyValue('border-block')).toBe('3px solid transparent');
    expect(band.getPropertyValue('background-clip')).toBe('border-box, border-box, padding-box');
    expect(band.getPropertyValue('background-origin')).toBe('border-box');
  });

  it('passes over its dots, which are on a sheet fixed to the window', () => {
    const { container } = render(<MemoryRouter><CourseBand /></MemoryRouter>);
    const sheet = container.querySelector('.course-band > .course-band__sheet');
    expect(sheet).toHaveAttribute('aria-hidden', 'true');
    expect(sheet).toBeEmptyDOMElement();
    const holder = (property: string) =>
      cssRules('.course-band__sheet')
        .map((rule) => rule.getPropertyValue(property))
        .join('');
    expect(holder('position')).toBe('absolute');
    expect(holder('pointer-events')).toBe('none');
    expect(holder('clip-path')).toMatch(/^inset\(0(px)?\)$/);
    expect(holder('mask-image')).toBe(''); // as strong by the title as at the foot
    expect(cssRules('.course-band__sheet::before')[0].getPropertyValue('position')).toBe('absolute');
    const moving = cssRules('.course-band__sheet::before', 'prefers-reduced-motion: no-preference');
    expect(moving.map((rule) => rule.getPropertyValue('position'))).toEqual(['fixed']);
    expect(cssRules('.course-band__sheet::before', 'min-width')).toHaveLength(0); // phones too
    expect(cssRules('.course-band::before')).toHaveLength(0);
  });
});
