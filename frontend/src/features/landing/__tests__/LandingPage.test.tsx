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
  it('renders the seven sections in order', () => {
    const { container } = renderAt();
    expect(Array.from(container.querySelectorAll('section[id]')).map((section) => section.id)).toEqual([
      'top',
      'observe',
      'account',
      'build',
      'building-with-ai',
      'run-the-course',
      'projects',
    ]);
  });

  it('names every section by its heading', () => {
    renderAt();
    for (const name of [
      "See every team's work",
      'Know where every team stands',
      'Who did what, on the record',
      'Their own assistant fills the board',
      'Prompting and praying is not a process',
      'Everything else a project course needs',
      'What teams built for their sponsors',
    ]) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('marks exactly one section as coming soon', () => {
    const { container } = renderAt();
    expect(screen.getAllByText('Soon')).toHaveLength(1);
    expect(container.querySelectorAll('.spotlight__stage--preview')).toHaveLength(1);
  });

  it('keeps every stage out of the accessibility tree and out of the tab order', () => {
    const { container } = renderAt();
    const stages = container.querySelectorAll('.spotlight__stage, .hero__board');
    expect(stages).toHaveLength(5);
    stages.forEach((stage) => {
      expect(stage).toHaveAttribute('aria-hidden', 'true');
      expect(stage).toHaveAttribute('inert');
    });
  });

  it('links the header and the footer to sections that exist', () => {
    const { container } = renderAt();
    const hashes = Array.from(
      container.querySelectorAll('header a[href^="/#"], footer a[href^="/#"]'),
      (link) => link.getAttribute('href')!.slice(2),
    );
    expect(hashes.length).toBeGreaterThanOrEqual(6);
    for (const id of hashes) expect(container.querySelector(`section[id="${id}"]`)).not.toBeNull();
  });

  it('links the header and footer to the project showcase', () => {
    renderAt();
    const primary = screen.getByRole('navigation', { name: 'Primary' });
    const footer = screen.getByRole('contentinfo');
    expect(within(primary).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
    expect(within(footer).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
  });

  it('scrolls to the section named in the address', () => {
    renderAt('/#account');
    expect(scrolledTo).toEqual([document.getElementById('account')]);
  });

  it('opens at the top for an address the page no longer has', () => {
    renderAt('/#messaging');
    expect(scrolledTo).toEqual([]);
  });

  it('says none of what the app cannot do', () => {
    const { container } = renderAt();
    expect(container.textContent).not.toMatch(/auto-assign|by skills|history of every move|Milestones|Discord/i);
  });
});
