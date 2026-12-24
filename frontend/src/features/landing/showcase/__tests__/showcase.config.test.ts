import { describe, expect, it } from 'vitest';
import { findProject, HIGHLIGHT_MAX, INSTITUTIONS, PROJECTS, projectsFor, TAGLINE_MAX } from '../showcase.config';

describe('showcase config', () => {
  it('has unique, URL-safe slugs', () => {
    const slugs = PROJECTS.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    slugs.forEach((s) => expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/));
  });

  it('gives every record a thumbnail with alt text and a tagline within the limit', () => {
    PROJECTS.forEach((p) => {
      expect(p.thumbnail.src).toBeTruthy();
      expect(p.thumbnail.alt.trim().length).toBeGreaterThan(10);
      expect(p.tagline.length).toBeLessThanOrEqual(TAGLINE_MAX);
      expect(p.summary.length).toBeGreaterThan(0);
    });
  });

  it('gives every project its own thumbnail', () => {
    expect(new Set(PROJECTS.map((p) => p.thumbnail.src)).size).toBe(PROJECTS.length);
  });

  it('gives every sponsored record a described poster, its PDF linked once', () => {
    PROJECTS.filter((p) => p.kind === 'sponsored').forEach((p) => {
      expect(p.poster?.src).toBeTruthy();
      expect(p.poster?.alt.trim().length).toBeGreaterThan(10);
      expect(p.poster?.pdfUrl).toMatch(/^https:\/\//);
      expect(p.links.map((l) => l.href)).not.toContain(p.poster?.pdfUrl);
    });
  });

  it('names a sponsor on every sponsored record and none on a student one', () => {
    PROJECTS.forEach((p) => expect(Boolean(p.sponsor)).toBe(p.kind === 'sponsored'));
  });

  it('gives every sponsored record its own logo and no student one a logo', () => {
    PROJECTS.forEach((p) => expect(Boolean(p.sponsorLogo)).toBe(p.kind === 'sponsored'));
    const logos = PROJECTS.flatMap((p) => (p.sponsorLogo ? [p.sponsorLogo] : []));
    expect(new Set(logos).size).toBe(logos.length);
  });

  it('ties every record to a configured institution', () => {
    const ids = INSTITUTIONS.map((i) => i.id);
    PROJECTS.forEach((p) => expect(ids).toContain(p.institution));
  });

  it('lists five sponsored projects and DAWLab for UC Santa Cruz', () => {
    expect(projectsFor('ucsc', 'sponsored').map((p) => p.slug)).toEqual([
      'attack-of-the-llms',
      'experiment-visualization-tool',
      'x-ray-artifact-detection',
      'dell-lcbot',
      'island-earth-odyssey',
    ]);
    expect(projectsFor('ucsc', 'student').map((p) => p.slug)).toEqual(['dawlab']);
    expect(projectsFor('nowhere', 'sponsored')).toEqual([]);
  });

  it('keeps every highlight short, and on sponsored records only', () => {
    const withLine = PROJECTS.filter((p) => p.highlight !== undefined);
    expect(withLine.map((p) => p.slug)).toEqual(['attack-of-the-llms', 'experiment-visualization-tool', 'dell-lcbot']);
    for (const p of withLine) {
      expect(p.kind).toBe('sponsored');
      expect(p.highlight!.trim().length).toBeGreaterThan(0);
      expect(p.highlight!.length).toBeLessThanOrEqual(HIGHLIGHT_MAX);
    }
  });

  it('finds a project by slug', () => {
    expect(findProject('dell-lcbot')?.title).toBe('Dell LCBot');
    expect(findProject('nope')).toBeUndefined();
  });
});
