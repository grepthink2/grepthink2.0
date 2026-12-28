import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import { stubMedia } from '../../__tests__/stubMedia';
import { projectsFor } from '../showcase.config';
import ShowcasePage from '../ShowcasePage';

vi.mock('../showcase.config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../showcase.config')>();
  return { ...actual, projectsFor: vi.fn(actual.projectsFor) };
});

const realProjectsFor = vi.mocked(projectsFor).getMockImplementation()!;

let motion: ReturnType<typeof stubMotion> | undefined;
afterEach(() => {
  motion?.restore();
  motion = undefined;
  vi.unstubAllGlobals();
  vi.mocked(projectsFor).mockImplementation(realProjectsFor);
});

/** The address, and how the last navigation got there. */
const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return (
    <>
      <span data-testid="location">{`${pathname}${search}`}</span>
      <span data-testid="navigation">{useNavigationType()}</span>
    </>
  );
};

const renderAt = (...entries: string[]) =>
  render(
    <MemoryRouter initialEntries={entries}>
      <Routes>
        <Route path="/projects" element={<ShowcasePage />} />
        <Route path="/projects/:slug" element={<ShowcasePage />} />
        <Route path="/contact" element={<p>Contact page</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );

const at = (path: string) => expect(screen.getByTestId('location').textContent).toBe(path);

describe('ShowcasePage', () => {
  it('opens on the sponsored tab with nine cards', () => {
    const { container } = renderAt('/projects');
    expect(container.querySelector('.showcase-card__highlight')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: /Built by UC Santa Cruz students/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Sponsored projects/ })).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getAllByRole('link', {
        name: /Brinqa|Arsenal Bio|Oxford Instruments|Dell Technologies|See Change Now|Police Department|Keysight|Nutanix/,
      }),
    ).toHaveLength(9);
  });

  it('selects the student tab from the URL', () => {
    renderAt('/projects?tab=student');
    expect(screen.getByRole('tab', { name: /Student projects/ })).toHaveAttribute('aria-selected', 'true');
    const card = screen.getByRole('link', { name: /DAWLab/ });
    expect(card).toHaveAttribute('href', '/projects/dawlab');
    expect(within(card).getByText('CSE 115A · Fall 2025')).toBeInTheDocument();
  });

  it.each(['/projects?tab=nonsense', '/projects?tab=sponsored'])('falls back to sponsored at %s', (path) => {
    renderAt(path);
    expect(screen.getByRole('tab', { name: /Sponsored projects/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches tabs and puts the choice in the URL', async () => {
    renderAt('/projects');
    await userEvent.click(screen.getByRole('tab', { name: /Student projects/ }));
    at('/projects?tab=student');
    await userEvent.click(screen.getByRole('tab', { name: /Sponsored projects/ }));
    at('/projects');
  });

  it('offers UC Santa Cruz as the only institution', () => {
    renderAt('/projects');
    const select = screen.getByRole('combobox', { name: 'Institution' });
    expect(select).toHaveValue('ucsc');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['UC Santa Cruz']);
  });

  it('says so when a tab has no projects', () => {
    vi.mocked(projectsFor).mockReturnValue([]);
    renderAt('/projects');
    expect(screen.getByText('No projects here yet.')).toBeInTheDocument();
  });

  it('ends with the sponsor call to action and the affiliation note', () => {
    renderAt('/projects');
    const band = screen.getByRole('region', { name: 'Bring a project to CSE 115' });
    expect(within(band).getAllByRole('link').map((link) => link.textContent)).toEqual(['Sponsor a project']);
    expect(within(band).getByRole('link')).toHaveAttribute('href', '/contact');
    expect(screen.getByText(/Baskin Engineering Corporate Sponsored Senior Projects Program/)).toBeInTheDocument();
  });
});

describe('a project URL', () => {
  it('opens the project named in the URL, on its own tab', async () => {
    renderAt('/projects/dawlab');
    expect(await screen.findByRole('dialog', { name: 'DAWLab' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Student projects/, hidden: true })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the outcome, poster and team of a sponsored project', async () => {
    renderAt('/projects/attack-of-the-llms');
    const dialog = await screen.findByRole('dialog', { name: 'Attack of the LLMs' });
    expect(within(dialog).getByText('Brinqa · 2024-25 · CSE 115B/C')).toBeInTheDocument();
    expect(within(dialog).getByText('Outcome')).toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: /Project poster for Attack of the LLMs/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Poster (PDF)' })).toHaveAttribute(
      'href',
      expect.stringContaining('drive.google.com'),
    );
    expect(within(dialog).getByText('Team')).toBeInTheDocument();
  });

  it('sends an unknown project back to the list', () => {
    renderAt('/projects/not-a-project');
    at('/projects');
    expect(screen.getByTestId('navigation')).toHaveTextContent('REPLACE');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('returns to the list on close after a direct visit', async () => {
    renderAt('/contact', '/projects/dawlab');
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
    at('/projects?tab=student');
    expect(screen.getByTestId('navigation')).toHaveTextContent('REPLACE');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('goes back one entry on close after opening from a card', async () => {
    motion = stubMotion();
    renderAt('/contact', '/projects');
    await userEvent.click(screen.getByRole('link', { name: /Dell LCBot/ }));
    at('/projects/dell-lcbot');
    expect(screen.getByTestId('navigation')).toHaveTextContent('PUSH');
    const close = await screen.findByRole('button', { name: 'Close' });
    // A double press: the second one lands while the dialog leaves, and must not leave the list.
    await userEvent.dblClick(close);
    at('/projects');
    expect(screen.getByTestId('navigation')).toHaveTextContent('POP');
    await motion.finish();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the project in the dialog while it closes', async () => {
    motion = stubMotion();
    renderAt('/projects/dawlab');
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
    at('/projects?tab=student');
    expect(screen.getByRole('dialog', { name: 'DAWLab' })).toBeInTheDocument();
  });

  it('staggers its cards in once: not on a change of tab, and not as a project opens and closes', async () => {
    motion = stubMotion();
    renderAt('/projects');
    const moved = () => motion!.played.filter(({ el }) => el.matches('.showcase__grid > li'));
    // jsdom lays nothing out, so every card counts as in the window.
    expect(moved()).toHaveLength(9);
    expect(moved()[0].frames[0]).toMatchObject({ opacity: 0, translate: '0px 6px' });
    expect(moved()[1].timing.delay).toBeGreaterThan(moved()[0].timing.delay as number);

    await userEvent.click(screen.getByRole('tab', { name: /Student projects/ }));
    await userEvent.click(screen.getByRole('tab', { name: /Sponsored projects/ }));
    await userEvent.click(screen.getByRole('link', { name: /Dell LCBot/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
    expect(moved()).toHaveLength(9);
  });

  it('shows its cards at once under reduced motion', () => {
    motion = stubMotion({ reduced: true });
    stubMedia({ '(prefers-reduced-motion: reduce)': true });
    renderAt('/projects');
    expect(motion.played).toEqual([]);
  });
});
