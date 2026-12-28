import { render } from '@testing-library/react';
import { Scene } from '@components/Scene/Scene';
import { buildSidebarConfig } from '@features/app/config/sidebar';
import type { HelpRole } from '../../guideTypes';
import { helpContent } from '..';

const { sets, guides, scenes } = helpContent;
const written = Object.values(guides);
const drawn = Object.entries(scenes);
const words = (text: string) => text.replaceAll('**', '').split(/\s+/).filter(Boolean);
const planned = (role: HelpRole) => [...sets[role].start_here, ...sets[role].more];
const ROLES: HelpRole[] = ['student', 'ta', 'instructor'];

// The pages the scenes are pictures of, as text, read only when a scene names one.
const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**'], { query: '?raw', import: 'default' });
// JSX writes some characters as entities, and breaks a line where it likes.
const flat = (text: string) =>
  text.replaceAll('&amp;', '&').replace(/&apos;|&#39;/g, "'").replaceAll('&quot;', '"').replace(/\s+/g, ' ');

describe('the sets', () => {
  it.each(ROLES)('gives a %s three guides to start with, all of them written', (role) => {
    expect(sets[role].start_here).toHaveLength(3);
    for (const id of sets[role].start_here) expect(guides).toHaveProperty(id);
  });

  it('names a guide once: roles that do the same thing have an id each', () => {
    const ids = ROLES.flatMap(planned);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the guides', () => {
  it('has one for every file, under the id its file is named by', () => {
    const files = Object.keys(import.meta.glob('../guides/*.tsx')).map((path) => path.replace(/^.*\/|\.tsx$/g, ''));
    expect(Object.keys(guides).sort()).toEqual(files.sort());
  });

  it.each(written)('$id is planned for one role', ({ id }) => {
    expect(ROLES.filter((role) => planned(role).includes(id))).toHaveLength(1);
  });

  it.each(written)('$id is as short as a guide has to be', ({ title, steps }) => {
    expect(words(title).length).toBeLessThanOrEqual(4);
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps.length).toBeLessThanOrEqual(4);
    for (const { text } of steps) {
      expect(words(text).length, text).toBeLessThanOrEqual(14);
      expect(text, 'one sentence').toMatch(/^[^.]+\.$/);
      expect(text.split('**').length % 2, `${text} closes its bold`).toBe(1);
    }
  });

  it.each(written.filter(({ open }) => 'to' in open))('$id calls a page of the sidebar what the sidebar does', ({ id, open }) => {
    const role = ROLES.find((r) => planned(r).includes(id))!;
    const items = buildSidebarConfig({ canCreateClasses: role === 'instructor', classRole: role })
      .flatMap((section) => section.groups.flatMap((group) => group.items));
    // A guide may open a place the sidebar does not list, such as a section of Settings, or a part of a page it does: "Home · Schedule".
    const item = items.find(({ path }) => 'to' in open && path === open.to);
    if (item) expect(open.label.split(' · ')[0]).toBe(item.label);
    else expect('to' in open && open.to).toMatch(/^\/app\/./);
  });

  it('has a scene for every step, and none that no step shows', () => {
    // A set: guides for two roles may share a scene.
    const named = new Set(written.flatMap(({ steps }) => steps.map(({ scene }) => scene)));
    expect([...named].sort()).toEqual(Object.keys(scenes).sort());
  });

  it('draws each scene in one file, so that none replaces another', () => {
    const files = import.meta.glob<{ scenes: object }>('../guides/*.tsx', { eager: true });
    const ids = Object.values(files).flatMap((file) => Object.keys(file.scenes));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe.each(drawn)('the scene %s', (_id, { place, from, says, spotlight, anchor, draw }) => {
  it('marks one control, in a picture that takes no focus', async () => {
    const { container } = render(<Scene still place={place} spotlight={spotlight} anchor={anchor}>{draw()}</Scene>);
    const stage = container.querySelector<HTMLElement>('.gt-scene__stage')!;
    const spots = stage.querySelectorAll('[data-spot]');
    expect(spots).toHaveLength(1);
    await new Promise((resolve) => { setTimeout(resolve); }); // a dialog over the page would take it a moment later
    expect(document.body).toHaveFocus();
    if (typeof spotlight.target === 'string') {
      const control = stage.querySelector(spotlight.target);
      expect(control).not.toBeNull();
      expect(spots[0]).toContainElement(control as HTMLElement);
    } else {
      expect(spotlight.target(stage)).not.toBeNull();
    }
  });

  it('is still true of its file', async () => {
    const source = sources[`/src/${from}`];
    expect(source, `${from} is there`).toBeDefined();
    const text = flat(await source());
    expect(says).not.toHaveLength(0);
    expect(says.filter((word) => !text.includes(flat(word))), `no longer in ${from}`).toEqual([]);
  });
});
