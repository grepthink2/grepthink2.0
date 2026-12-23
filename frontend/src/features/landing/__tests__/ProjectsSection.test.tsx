import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import ProjectsCards from '../components/ProjectsCards';
import ProjectsSection from '../components/ProjectsSection';

afterEach(() => {
  vi.doUnmock('../components/ProjectsCards');
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('ProjectsSection', () => {
  it('shows the three featured projects, each with its line and its own address', async () => {
    render(<MemoryRouter><ProjectsSection /></MemoryRouter>);
    const section = screen.getByRole('region', { name: 'What teams built for their sponsors' });
    expect(section).toHaveAttribute('id', 'projects');
    const cards = await within(section).findAllByRole('link', { name: /Attack of the LLMs|Experiment Visualization Tool|Dell LCBot/ });
    expect(cards.map((c) => c.getAttribute('href'))).toEqual([
      '/projects/attack-of-the-llms', '/projects/experiment-visualization-tool', '/projects/dell-lcbot',
    ]);
    for (const line of [
      "Being adopted as part of Brinqa's internal text-to-BQL system",
      'Designed to replace visualizing experiments by hand',
      'Finding the right documents, from several days to seconds',
    ]) {
      expect(within(section).getByText(line)).toBeInTheDocument();
    }
    expect(within(section).getAllByRole('heading', { level: 3 })).toHaveLength(3);
    expect(within(section).getByRole('link', { name: 'See all projects' })).toHaveAttribute('href', '/projects');
    expect(within(section).getByRole('link', { name: 'Sponsor a project' })).toHaveAttribute('href', '/contact');
    expect(within(section).getByText('Company names belong to their owners.')).toBeInTheDocument();
  });

  it('opens a project as an address of its own, so closing it goes to the list', () => {
    function Where() {
      const { pathname, state } = useLocation();
      return <output>{JSON.stringify({ pathname, state })}</output>;
    }
    render(<MemoryRouter><ProjectsCards /><Where /></MemoryRouter>);
    fireEvent.click(screen.getByRole('link', { name: /Dell LCBot/ }));
    expect(screen.getByRole('status')).toHaveTextContent('{"pathname":"/projects/dell-lcbot","state":null}');
  });

  it('skips a slug that matches no project', () => {
    render(<MemoryRouter><ProjectsCards slugs={['gone', 'dell-lcbot']} /></MemoryRouter>);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('keeps its heading and actions when the cards cannot load, and gives their room back', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.resetModules();
    vi.doMock('../components/ProjectsCards', () => {
      throw new Error('chunk gone');
    });
    const { default: Section } = await import('../components/ProjectsSection');
    const { MemoryRouter: Router } = await import('react-router-dom');
    const { container } = render(<Router><Section /></Router>);
    await vi.waitFor(() => expect(container.querySelector('.projects-section__cards')).toBeNull());
    expect(screen.getByRole('heading', { level: 2, name: 'What teams built for their sponsors' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See all projects' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sponsor a project' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Dell LCBot/ })).not.toBeInTheDocument();
  });

  it('reserves room for the cards', () => {
    render(<MemoryRouter><ProjectsSection /></MemoryRouter>);
    expect(cssRules('.projects-section__cards')[0].getPropertyValue('min-height')).toMatch(/px$/);
    expect(cssRules('.projects-section__cards', 'min-width: 768px')[0].getPropertyValue('min-height')).toMatch(/px$/);
  });
});
