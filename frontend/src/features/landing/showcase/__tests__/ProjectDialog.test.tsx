import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ProjectDialog from '../ProjectDialog';
import type { ShowcaseProject } from '../showcase.config';

const sponsoredProject: ShowcaseProject = {
  slug: 'bike-share-map',
  kind: 'sponsored',
  institution: 'ucsc',
  title: 'Bike Share Map',
  tagline: 'Find available bikes and docks nearby.',
  summary: ['Riders needed a way to find bikes nearby.', 'The team built a live station map.'],
  sponsor: 'City Transit',
  term: '2024-25',
  course: 'CSE 115B/C',
  outcome: 'The sponsor adopted the map.',
  team: ['Avery', 'Jordan'],
  thumbnail: { src: '/bike-share-thumb.webp', alt: 'Map with bike share stations' },
  poster: {
    src: '/bike-share-poster.webp',
    alt: 'Project poster showing the map and station data',
    pdfUrl: 'https://example.edu/poster.pdf',
  },
  links: [{ label: 'Project site', href: 'https://example.edu/bike-share' }],
};

const studentProject: ShowcaseProject = {
  slug: 'garden-log',
  kind: 'student',
  institution: 'ucsc',
  title: 'Garden Log',
  tagline: 'Keep track of watering and harvests.',
  summary: ['The team built a shared log for community gardens.'],
  term: '',
  course: 'CSE 115A',
  team: [],
  thumbnail: { src: '/garden-log-thumb.webp', alt: 'Garden Log calendar view' },
  links: [],
};

describe('ProjectDialog', () => {
  it('shows the title, subtitle, summary, outcome, poster, team and links', () => {
    render(<ProjectDialog project={sponsoredProject} open onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', {
      name: 'Bike Share Map',
      description: 'City Transit · 2024-25 · CSE 115B/C',
    });
    const body = within(dialog);

    for (const paragraph of sponsoredProject.summary) {
      expect(body.getByText(paragraph)).toBeInTheDocument();
    }
    expect(body.getByRole('heading', { name: 'Outcome' })).toBeInTheDocument();
    expect(body.getByText('The sponsor adopted the map.')).toBeInTheDocument();
    expect(body.getByRole('img', { name: 'Project poster showing the map and station data' })).toBeInTheDocument();
    const poster = body.getByRole('link', { name: 'Project poster showing the map and station data' });
    expect(poster).toHaveAttribute('href', '/bike-share-poster.webp');
    expect(poster).toHaveAttribute('target', '_blank');
    expect(poster).toHaveAttribute('rel', 'noreferrer');
    expect(body.getByRole('link', { name: 'Poster (PDF)' })).toHaveAttribute('href', 'https://example.edu/poster.pdf');
    expect(body.getByRole('heading', { name: 'Team' })).toBeInTheDocument();
    expect(body.getByText('Avery')).toBeInTheDocument();
    expect(body.getByText('Jordan')).toBeInTheDocument();
    expect(body.getByRole('link', { name: 'Project site' })).toHaveAttribute('href', 'https://example.edu/bike-share');
  });

  it('shows only the available content when optional sections and subtitle parts are empty', () => {
    render(<ProjectDialog project={studentProject} open onClose={vi.fn()} />);
    const body = within(screen.getByRole('dialog', { name: 'Garden Log', description: 'CSE 115A' }));

    expect(body.getByText('The team built a shared log for community gardens.')).toBeInTheDocument();
    expect(body.queryByRole('heading', { name: 'Outcome' })).not.toBeInTheDocument();
    expect(body.queryByRole('heading', { name: 'Team' })).not.toBeInTheDocument();
    expect(body.queryByRole('img')).not.toBeInTheDocument();
    expect(body.queryByRole('link')).not.toBeInTheDocument();
  });

  it('calls onClose when the close button is pressed', async () => {
    const onClose = vi.fn();
    render(<ProjectDialog project={studentProject} open onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
