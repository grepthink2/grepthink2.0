/** The TA pages move with the kit's motion alone: no keyframes, durations or curves of their own. */
import { expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import '@features/people/people.scss';

const sources = {
  ...import.meta.glob<string>(['../{TAManagement,TAMeetings,TAReview,FinalReviews,FinalReviewDetail}.scss', '../../components/{TAManagement,TAReview}/*.scss'], {
    query: '?raw', import: 'default', eager: true,
  }),
  ...import.meta.glob<string>('../../../people/*.scss', { query: '?raw', import: 'default', eager: true }),
};

it('has the stylesheets of every page', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(9);
});

it.each(Object.entries(sources))('%s has no keyframes, duration, curve or reduced-motion rule of its own', (_path, scss) => {
  const code = scss.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(code).not.toMatch(/@keyframes|cubic-bezier|prefers-reduced-motion|gt-popover-enter/);
  expect(code).not.toMatch(/\b(?:transition|animation)[\w-]*\s*:[^;]*\b\d*\.?\d+m?s\b/);
});

it('leaves the staff links’ reduced motion to the app-wide rule', () => {
  expect(cssRules('.gt-profile-staff__link', 'prefers-reduced-motion')).toHaveLength(0);
});
