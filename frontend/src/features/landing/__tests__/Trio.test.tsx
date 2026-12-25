import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import Trio, { PINNED_QUERY } from '../components/spotlights/Trio';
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

  it('never shows a scene the reader skipped', () => {
    const { container, show } = renderTrio({ current: 0 });
    show(2);
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['build']);
    expect(sceneNames(container, '.trio__scene[data-shown]')).toEqual(['observe', 'build']);
  });

  it('remembers what it has shown, so a chart draws the first time alone', () => {
    const { container, show } = renderTrio({ current: 0 });
    const observe = container.querySelector('.trio__scene.observe-stage');
    show(1);
    expect(observe).not.toHaveAttribute('data-active');
    expect(observe).toHaveAttribute('data-shown');
    show(0);
    expect(container.querySelector('.trio__scene.observe-stage')).toBe(observe);
    // The animation hangs on data-shown, which never goes, and not on data-active, which does.
    const [draw] = cssRules('.trio__stage:not(.trio__stage--still) .trio__scene[data-shown] .observe-burnup__done');
    expect(draw.getPropertyValue('animation')).toContain('var(--gt-dur-slow) var(--gt-ease-glide)');
    expect(draw.getPropertyValue('animation')).not.toContain('infinite');
    expect(cssRules('.trio__scene[data-active]')[0].getPropertyValue('animation')).toBe('');
  });

  it('changes scene by opacity alone', () => {
    renderTrio({ current: 0 });
    const [scene] = cssRules('.trio__scene');
    expect(scene.getPropertyValue('opacity')).toBe('0');
    expect(scene.getPropertyValue('transition')).toBe('opacity var(--gt-dur-fast) linear');
    expect(scene.getPropertyValue('transform')).toBe('');
    const [active] = cssRules('.trio__scene[data-active]');
    expect(active.getPropertyValue('opacity')).toBe('1');
    expect(active.getPropertyValue('transform')).toBe('');
  });

  it("holds a scene's cards still: the stage arrives, and they are on it", () => {
    renderTrio({ current: 0 });
    const [cards] = cssRules('.trio__scene .stage-card');
    expect(cards.getPropertyValue('opacity')).toBe('1');
    expect(cards.getPropertyValue('transform')).toBe('none');
    expect(cards.getPropertyValue('transition')).toBe('none');
    expect(document.querySelector('.trio__stage')).toHaveClass('arrives-last');
    const [stage] = cssRules('.arrives-last');
    expect(stage.getPropertyValue('transform')).toContain('var(--gt-travel)');
    expect(stage.getPropertyValue('transition')).toContain('var(--gt-dur-base) var(--gt-ease-settle)');
    expect(cssRules('.arrives-last.is-seen')[0].getPropertyValue('opacity')).toBe('1');
  });

  it('gives each text most of a screen, and holds the stage under the header', () => {
    renderTrio({ current: 0 });
    expect(cssRules('.spotlight--caption')[0].getPropertyValue('min-height')).toBe('70vh');
    const [stage] = cssRules('.trio__stage');
    expect(stage.getPropertyValue('position')).toBe('sticky');
    expect(stage.getPropertyValue('top')).toMatch(/^max\(88px,/);
  });

  it('waits until the stage is on screen to show its first scene', () => {
    let arrive = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly onChange: IntersectionObserverCallback;
        private readonly targets: Element[] = [];
        constructor(onChange: IntersectionObserverCallback) {
          this.onChange = onChange;
        }
        observe(target: Element) {
          this.targets.push(target);
          if (target.matches('.trio__stage')) {
            arrive = () => this.onChange([{ target, isIntersecting: true } as unknown as IntersectionObserverEntry], this as never);
          }
        }
        disconnect() {}
      },
    );
    const { container, show } = renderTrio({ current: 0 });
    const stage = container.querySelector('.trio__stage');
    expect(stage).not.toHaveClass('is-seen');
    // The right scene is up already, and its chart has not drawn for nobody.
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['observe']);
    expect(sceneNames(container, '.trio__scene[data-shown]')).toEqual([]);
    show(2);
    act(() => arrive());
    expect(stage).toHaveClass('is-seen');
    expect(sceneNames(container, '.trio__scene[data-shown]')).toEqual(['build']);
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

  it('pins again on the right scene, with nothing playing twice', () => {
    const { container, show } = renderTrio({ current: 0 });
    expect(container.querySelector('.trio__stage')).not.toHaveClass('trio__stage--still');
    act(() => media.set(PINNED_QUERY, false));
    show(1);
    act(() => media.set(PINNED_QUERY, true));
    const stage = container.querySelector('.trio__stage');
    expect(stage).toHaveClass('is-seen', 'trio__stage--still');
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['account']);
  });

  it('is still when a page of bands becomes wide enough to pin', () => {
    media.set(PINNED_QUERY, false);
    const { container } = renderTrio({ current: 2 });
    act(() => media.set(PINNED_QUERY, true));
    expect(container.querySelector('.trio__stage')).toHaveClass('is-seen', 'trio__stage--still');
    expect(sceneNames(container, '.trio__scene[data-active]')).toEqual(['build']);
  });
});
