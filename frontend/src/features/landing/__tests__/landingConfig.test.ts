import { describe, expect, it } from 'vitest';
import { BAND_BADGES, FEATURED_PROJECT_SLUGS } from '../landing.config';
import { findProject } from '../showcase/showcase.config';

describe('landing config', () => {
  it.each(FEATURED_PROJECT_SLUGS)('%s is a sponsored project with a result line', (slug) => {
    const project = findProject(slug);
    expect(project?.kind).toBe('sponsored');
    expect(project?.highlight).toBeTruthy();
  });

  it('badges one band as coming soon', () => {
    expect(Object.entries(BAND_BADGES).filter(([, b]) => b === 'soon').map(([k]) => k)).toEqual(['ai']);
  });
});
