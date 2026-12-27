import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import sheetSource from '../components/_sheet.scss?raw';
import Trio, { PINNED_QUERY } from '../components/spotlights/Trio';
import { arrive, stubObserver } from './stubObserver';
import { stubMedia } from './stubMedia';

type Current = 0 | 1 | 2;

const trio = (current: Current) => (
  <MemoryRouter>
    <Trio current={current} />
  </MemoryRouter>
);

function renderTrio({ current }: { current: Current }) {
  const view = render(trio(current));
  return { ...view, show: (next: Current) => view.rerender(trio(next)) };
}

const sceneNames = (container: HTMLElement, selector: string) =>
  Array.from(container.querySelectorAll(selector), (scene) => /(\w+)-stage/.exec(scene.className)?.[1]);

afterEach(() => vi.unstubAllGlobals());

describe('Trio, where nothing pins', () => {
  it('is three ordinary bands, each with its own scene', () => {
    stubMedia({ [PINNED_QUERY]: false });
    const { container } = renderTrio({ current: 0 });
    expect(sceneNames(container, 'section .spotlight__stage')).toEqual(['observe', 'account', 'build']);
    expect(container.querySelectorAll('.spotlight__stage')).toHaveLength(3);
    expect(container.querySelector('.trio--pinned, .trio__stage, .spotlight--caption')).toBeNull();
  });

  it('is three bands where matchMedia is missing', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { container } = renderTrio({ current: 1 });
    expect(container.querySelectorAll('.spotlight__stage')).toHaveLength(3);
    expect(container.querySelector('.trio--pinned')).toBeNull();
  });

  it('pins from 1080px by 640px, and never with reduced motion', () => {
    expect(PINNED_QUERY).toBe('(min-width: 1080px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)');
  });
});

describe('Trio, pinned', () => {
  let media: ReturnType<typeof stubMedia>;
  beforeEach(() => {
    media = stubMedia({ [PINNED_QUERY]: true });
  });

  it('is three texts beside one stage', () => {
    const { container } = renderTrio({ current: 1 });
    expect(Array.from(container.querySelectorAll('section[id]'), (section) => section.id)).toEqual(['observe', 'account', 'build']);
    expect(screen.getAllByRole('region')).toHaveLength(3);
    const stages = container.querySelectorAll('.spotlight__stage');
    expect(stages).toHaveLength(1);
    expect(stages[0]).toHaveAttribute('aria-hidden', 'true');
    expect(stages[0]).toHaveAttribute('inert');
    expect(sceneNames(container, '.trio__scene')).toEqual(['observe', 'account', 'build']);
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['account']);
  });

  it('names the scenes in the stage, and marks the current one', () => {
    const { container, show } = renderTrio({ current: 0 });
    const steps = () =>
      Array.from(container.querySelectorAll('.trio__stage .trio__steps li'), (step) => [step.textContent, step.hasAttribute('data-active')]);
    expect(steps()).toEqual([['Progress', true], ['Reviews', false], ['Connector', false]]);
    show(2);
    expect(steps()).toEqual([['Progress', false], ['Reviews', false], ['Connector', true]]);
  });

  it('goes straight to a scene, past the one between', () => {
    const { container, show } = renderTrio({ current: 0 });
    show(2);
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['build']);
  });

  it('plays a scene only while it is the one shown, and keeps its chart in place between', () => {
    stubObserver();
    const { container, show } = renderTrio({ current: 0 });
    const chart = container.querySelector('.observe-burnup-card')!;
    act(() => arrive('.trio__stage', true));
    expect(chart).toHaveClass('stage-loop--playing');

    // A scene that is not shown is paused by a rule more specific than the one that plays it.
    const held = '.trio__scene:not([data-active]) .stage-loop';
    expect(cssRules(held)[0].getPropertyValue('--loop-state')).toBe('paused');
    expect(chart.matches(held)).toBe(false);
    show(1);
    expect(chart.matches(held)).toBe(true);
    show(0);
    expect(container.querySelector('.observe-burnup-card')).toBe(chart);
    expect(chart.matches(held)).toBe(false);
  });

  it('pauses the chart while the stage is out of view', () => {
    stubObserver();
    const { container } = renderTrio({ current: 0 });
    const chart = container.querySelector('.observe-burnup-card');
    act(() => arrive('.trio__stage', true));
    act(() => arrive('.trio__stage', false));
    expect(container.querySelector('.trio__stage')).toHaveClass('is-seen');
    expect(chart).toHaveClass('stage-loop');
    expect(chart).not.toHaveClass('stage-loop--playing');
  });

  it('changes scene by opacity alone', () => {
    renderTrio({ current: 0 });
    const [scene] = cssRules('.trio__scene');
    expect(scene.getPropertyValue('opacity')).toBe('0');
    expect(scene.getPropertyValue('transition')).toMatch(/^opacity var\(--gt-dur-fast\) linear,/);
    const [active] = cssRules('.trio__scene[data-active]');
    expect(active.getPropertyValue('opacity')).toBe('1');
    expect(active.getPropertyValue('transform')).toBe('');
  });

  it('arrives by fading in where it is, while its scenes rise onto it', () => {
    renderTrio({ current: 0 });
    const [cards] = cssRules('.trio__scene .stage-card');
    expect(cards.getPropertyValue('opacity')).toBe('1');
    expect(cards.getPropertyValue('transform')).toBe('none');
    expect(cards.getPropertyValue('transition')).toBe('none');
    expect(document.querySelector('.trio__stage')).toHaveClass('arrives-last');
    expect(cssRules('.arrives-last')[0].getPropertyValue('transition')).toContain('var(--gt-dur-base) var(--gt-ease-settle)');
    expect(cssRules('.arrives-last.is-seen')[0].getPropertyValue('opacity')).toBe('1');
    // The stage holds a sheet of dots fixed to the window, which a transform on the stage would take with it.
    expect(cssRules('.trio__stage.arrives-last')[0].getPropertyValue('transform')).toBe('none');
    const [scene] = cssRules('.trio__scene');
    expect(scene.getPropertyValue('transform')).toBe('translateY(var(--gt-travel))');
    expect(scene.getPropertyValue('transition')).toContain(
      'transform var(--gt-dur-base) var(--gt-ease-settle) calc(var(--gt-stagger-base) * 2)',
    );
    expect(cssRules('.is-seen > .trio__scene')[0].getPropertyValue('transform')).toBe('none');
  });

  it('floats only the cards of the scene it shows', () => {
    renderTrio({ current: 0 });
    const allowed = 'prefers-reduced-motion: no-preference';
    expect(cssRules('.stage-card', allowed)[0].getPropertyValue('animation-name')).toBe('stage-card-float');
    expect(cssRules('.stage-card', allowed)[0].getPropertyValue('animation-play-state')).toBe('paused');
    expect(cssRules('.is-seen .stage-card', allowed)[0].getPropertyValue('animation-play-state')).toBe('running');
    expect(cssRules('.trio__scene:not([data-active]) .stage-card')[0].getPropertyValue('animation-play-state')).toBe('paused');
  });

  it('is a window onto a sheet of dots, which goes the other way from the page while the stage holds', () => {
    const { container } = renderTrio({ current: 0 });
    expect(container.querySelectorAll('.trio__stage > .spotlight__sheet')).toHaveLength(1);
    expect(container.querySelector('.trio__stage')?.firstElementChild).toHaveClass('spotlight__sheet');
    // One rule for this stage and the preview's, only where there are scroll timelines and motion is allowed.
    const drifting = ':is(.trio__stage, .spotlight__stage--preview) .spotlight__sheet::before';
    const [sheet] = cssRules(drifting, 'animation-timeline: scroll()');
    expect(cssRules(drifting, 'prefers-reduced-motion: no-preference')[0]).toBe(sheet);
    // jsdom drops a shorthand that has a variable in it, so this one is read from the source.
    expect(sheetSource).toContain('animation: sheet-drift linear var(--sheet-steps, 66) both;');
    expect(sheet.getPropertyValue('animation-timeline')).toMatch(/^scroll\(root( block)?\)$/);
    // One step of the grid, with the sheet a step taller so that the window stays covered.
    expect(sheet.getPropertyValue('top')).toBe('-22px');
    const drift = Array.from(document.styleSheets)
      .flatMap((styles) => Array.from(styles.cssRules))
      .find((rule) => rule instanceof CSSKeyframesRule && rule.name === 'sheet-drift') as CSSKeyframesRule;
    expect(drift.cssText).toContain('translateY(22px)');
    expect(cssRules(drifting)).toHaveLength(0);
  });

  it('gives each text most of a screen, and holds the stage under the header', () => {
    renderTrio({ current: 0 });
    expect(cssRules('.spotlight--caption')[0].getPropertyValue('min-height')).toBe('70vh');
    const [stage] = cssRules('.trio__stage');
    expect(stage.getPropertyValue('position')).toBe('sticky');
    expect(stage.getPropertyValue('top')).toMatch(/^max\(88px,/);
  });

  it('waits until the stage is on screen to play its scene', () => {
    stubObserver();
    const { container } = renderTrio({ current: 0 });
    const playing = '.is-seen .stage-loop--playing';
    expect(container.querySelector('.trio__stage')).not.toHaveClass('is-seen');
    // The right scene is up already, and its chart has not started for nobody.
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['observe']);
    expect(container.querySelector(playing)).toBeNull();
    act(() => arrive('.trio__stage', true));
    expect(container.querySelector('.trio__stage')).toHaveClass('is-seen');
    expect(container.querySelector(playing)).toHaveClass('observe-burnup-card');
  });

  it('becomes three bands when the window can no longer pin, or motion is switched off', () => {
    const { container } = renderTrio({ current: 1 });
    const sections = Array.from(container.querySelectorAll('section[id]'));
    act(() => media.set(PINNED_QUERY, false));
    expect(container.querySelectorAll('section .spotlight__stage')).toHaveLength(3);
    expect(container.querySelector('.trio--pinned, .trio__stage')).toBeNull();
    // The same sections, so what the reader has seen stays seen.
    expect(Array.from(container.querySelectorAll('section[id]'))).toEqual(sections);
    for (const section of sections) expect(section).toHaveClass('is-seen');
  });

  it('pins again on the right scene, already in its place', () => {
    const { container, show } = renderTrio({ current: 0 });
    act(() => media.set(PINNED_QUERY, false));
    show(1);
    act(() => media.set(PINNED_QUERY, true));
    const stage = container.querySelector('.trio__stage');
    expect(stage).toHaveClass('is-seen');
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['account']);
  });

  it('is still when a page of bands becomes wide enough to pin', () => {
    stubObserver();
    media.set(PINNED_QUERY, false);
    const { container } = renderTrio({ current: 2 });
    act(() => media.set(PINNED_QUERY, true));
    expect(container.querySelector('.trio__stage')).toHaveClass('is-seen');
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['build']);
  });
});
