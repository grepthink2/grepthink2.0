import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { findProject } from '../showcase.config';
import ShowcaseCard from '../ShowcaseCard';

const StateProbe = () => <output>{JSON.stringify(useLocation().state)}</output>;

const renderCard = (slug: string, props: Partial<ComponentProps<typeof ShowcaseCard>> = {}) =>
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<ShowcaseCard project={findProject(slug)!} to="/opened" {...props} />} />
        <Route path="/opened" element={<StateProbe />} />
      </Routes>
    </MemoryRouter>,
  );

describe('ShowcaseCard', () => {
  it('shows no result line unless asked', () => {
    const { container } = renderCard('attack-of-the-llms');
    expect(container.querySelector('.showcase-card__highlight')).toBeNull();
  });

  it("shows the record's line when asked", () => {
    const { container } = renderCard('attack-of-the-llms', { showHighlight: true });
    expect(container.querySelector('.showcase-card__highlight')).toHaveTextContent(
      "Being adopted as part of Brinqa's internal text-to-BQL system",
    );
  });

  it('renders nothing extra for a record without one', () => {
    const { container } = renderCard('x-ray-artifact-detection', { showHighlight: true });
    expect(container.querySelector('.showcase-card__highlight')).toBeNull();
  });

  it('says it was opened from the list by default', async () => {
    renderCard('dell-lcbot');
    await userEvent.click(screen.getByRole('link'));
    expect(screen.getByRole('status')).toHaveTextContent('{"fromList":true}');
  });

  it('carries no state when told it was not', async () => {
    renderCard('dell-lcbot', { fromList: false });
    await userEvent.click(screen.getByRole('link'));
    expect(screen.getByRole('status')).toHaveTextContent('null');
  });

  it('takes the heading level of the page it sits on', () => {
    renderCard('dell-lcbot', { titleAs: 'h3' });
    expect(screen.getByRole('heading', { level: 3, name: 'Dell LCBot' })).toBeInTheDocument();
  });
});
