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
  it('ends with the closing band', () => {
    renderAt();
    const band = screen.getByRole('region', { name: 'Ready to run your class on grepthink?' });
    expect(within(band).getByText('Create a class and import your roster. Every team gets a scrum board and its own channels from day one.')).toBeInTheDocument();
    expect(within(band).getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/select');
    expect(within(band).getByRole('link', { name: 'Talk to us' })).toHaveAttribute('href', '/contact');
  });

  it('links the header and footer to the project showcase', () => {
    renderAt();
    const primary = screen.getByRole('navigation', { name: 'Primary' });
    const footer = screen.getByRole('contentinfo');
    expect(within(primary).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
    expect(within(footer).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
  });
});
