import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import { cssRules } from '@/test/cssRules';
import ProjectList, { type UiProject } from '../ProjectList';

const trailhead: UiProject = {
  id: 'p-trailhead',
  name: 'Trailhead',
  students: 3,
  poName: 'Ana Lopez',
  poEmail: 'alopez@ucsc.edu',
  smName: 'Unassigned',
  smEmail: '',
  sentiment: 'neutral',
};

// A Product Owner with no name on their profile: the backend sends their address as the name.
const beacon: UiProject = {
  ...trailhead,
  id: 'p-beacon',
  name: 'Beacon',
  poName: 'beacon.po@ucsc.edu',
  poEmail: 'beacon.po@ucsc.edu',
};

/** The desktop table's row for `name` (the mobile cards render the same projects outside the table). */
function tableRow(name: string) {
  render(<ProjectList projects={[trailhead, beacon]} loading={false} error={null} />);
  return screen.getAllByRole('row').find((row) => within(row).queryByText(name))!;
}

describe('ProjectList', () => {
  it("shows a Product Owner's name above their mail link", () => {
    const row = tableRow('Trailhead');

    expect(within(row).getByText('Ana Lopez')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'alopez@ucsc.edu' })).toHaveAttribute(
      'href',
      'mailto:alopez@ucsc.edu',
    );
  });

  it('shows the address of a Product Owner with no name once, as the mail link', () => {
    const row = tableRow('Beacon');

    expect(within(row).getAllByText('beacon.po@ucsc.edu')).toHaveLength(1);
    expect(within(row).getByRole('link', { name: 'beacon.po@ucsc.edu' })).toHaveAttribute(
      'href',
      'mailto:beacon.po@ucsc.edu',
    );
  });

  it('shows Unassigned and a dash when a team has no Scrum Master', () => {
    const row = tableRow('Trailhead');

    expect(within(row).getByText('Unassigned')).toBeInTheDocument();
    expect(within(row).getByText('—')).toBeInTheDocument();
  });

  it('opens a project from the button in its first cell, and only from there', () => {
    const onProjectClick = vi.fn();
    render(<ProjectList projects={[trailhead, beacon]} loading={false} error={null} onProjectClick={onProjectClick} />);
    const row = screen.getAllByRole('row').find((r) => within(r).queryByText('Trailhead'))!;

    fireEvent.click(within(row).getByText('3'));
    expect(onProjectClick).not.toHaveBeenCalled();

    const open = within(row).getByRole('button', { name: 'Trailhead' });
    expect(row.querySelector('td, th')).toContainElement(open);
    fireEvent.click(open);
    expect(onProjectClick).toHaveBeenCalledWith(trailhead);
  });

  it('previews a project as a member without opening it', () => {
    const onProjectClick = vi.fn();
    const onPreviewMember = vi.fn();
    render(
      <ProjectList
        projects={[trailhead]}
        loading={false}
        error={null}
        onProjectClick={onProjectClick}
        onPreviewMember={onPreviewMember}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Preview Trailhead as a member' }));
    expect(onPreviewMember).toHaveBeenCalledWith(trailhead);
    expect(onProjectClick).not.toHaveBeenCalled();
  });

  // The phone cards are hidden at the test's desktop width, so these queries include hidden elements.
  it("opens a project from its phone card's button", () => {
    const onProjectClick = vi.fn();
    render(<ProjectList projects={[trailhead, beacon]} loading={false} error={null} onProjectClick={onProjectClick} />);
    const cards = screen.getByRole('list', { hidden: true });

    expect(within(cards).getAllByRole('listitem', { hidden: true })).toHaveLength(2);
    fireEvent.click(within(cards).getByRole('button', { name: 'Beacon', hidden: true }));
    expect(onProjectClick).toHaveBeenCalledWith(beacon);
  });

  it('says so when a class has no projects, and when they fail to load', () => {
    const { rerender } = render(<ProjectList projects={[]} loading={false} error={null} />);
    expect(screen.getByText('No projects yet.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { hidden: true })).not.toBeInTheDocument();

    rerender(<ProjectList projects={[]} loading={false} error="timeout" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Error loading projects: timeout');
  });

  it('shows the empty list and the error in the card, outside the table, so they wrap at its width', () => {
    const { rerender } = render(<ProjectList projects={[]} loading={false} error={null} />);
    expect(screen.getByText('No projects yet.').closest('table')).toBeNull();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    rerender(<ProjectList projects={[trailhead]} loading={false} error="timeout" />);
    expect(screen.getByRole('alert').closest('table')).toBeNull();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it("hides the actions column's cells until hover, but never its header", () => {
    render(<ProjectList projects={[trailhead]} loading={false} error={null} />);

    expect(cssRules('.projects-table__arrow-cell').map((r) => r.getPropertyValue('opacity'))).not.toContain('0');
    expect(cssRules('td.projects-table__arrow-cell').map((r) => r.getPropertyValue('opacity'))).toContain('0');
  });

  it("rings a focused phone card once, around the card and not around its name", () => {
    render(<ProjectList projects={[trailhead]} loading={false} error={null} />);

    const onName = cssRules('.projects-table__mobile-name:focus-visible', 'max-width: 768px');
    expect(onName.map((r) => r.getPropertyValue('box-shadow'))).toContain('none');
    const onCard = cssRules('.projects-table__mobile-name:focus-visible::after', 'max-width: 768px');
    expect(onCard.map((r) => r.getPropertyValue('box-shadow'))).toContain('var(--gt-focus-ring)');
  });

  it('plays its rows in once, on the first data, and not on a sort', () => {
    const motion = stubMotion();
    try {
      const { rerender } = render(<ProjectList projects={[]} loading error={null} />);
      expect(motion.played).toHaveLength(0);
      rerender(<ProjectList projects={[trailhead, beacon]} loading={false} error={null} />);
      const rows = () => motion.played.filter(({ el }) => el.matches('tbody > tr'));
      expect(rows().map(({ el }) => el.querySelector('td, th')?.textContent)).toEqual(['Beacon', 'Trailhead']);
      expect(motion.played.filter(({ el }) => el.matches('.projects-table__mobile-card'))).toHaveLength(2);

      const before = motion.played.length;
      fireEvent.click(screen.getByRole('button', { name: /Team Size/ }));
      rerender(<ProjectList projects={[{ ...trailhead, students: 9 }, beacon]} loading={false} error={null} />);
      expect(motion.played).toHaveLength(before);
    } finally {
      motion.restore();
    }
  });
});
