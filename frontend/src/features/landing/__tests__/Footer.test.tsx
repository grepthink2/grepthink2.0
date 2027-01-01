import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import Footer from '../components/Footer';

it("stands on the course band's green, over the same sheet of dots", () => {
  const { container } = render(<MemoryRouter><Footer /></MemoryRouter>);
  const sheet = container.querySelector('.landing-footer > .landing-footer__sheet');
  expect(sheet).toHaveAttribute('aria-hidden', 'true');
  expect(cssRules('.landing-footer')[0].getPropertyValue('background-color')).toBe('rgb(15, 42, 32)');
  const moving = cssRules('.landing-footer__sheet::before', 'prefers-reduced-motion: no-preference');
  expect(moving.map((rule) => rule.getPropertyValue('position'))).toEqual(['fixed']);
});
