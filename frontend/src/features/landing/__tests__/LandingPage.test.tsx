import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import LandingPage from '../LandingPage';

const originalScrollIntoView = Element.prototype.scrollIntoView;
let scrolledTo: Element[] = [];

beforeEach(() => {
  scrolledTo = [];
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolledTo.push(this);
  };
});

afterEach(() => {
  Element.prototype.scrollIntoView = originalScrollIntoView;
});

const renderAt = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <LandingPage />
    </MemoryRouter>,
  );

describe('LandingPage', () => {
  it('links the header and footer to the project showcase', () => {
    renderAt();
    const primary = screen.getByRole('navigation', { name: 'Primary' });
    const footer = screen.getByRole('contentinfo');
    expect(within(primary).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
    expect(within(footer).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
  });
});
