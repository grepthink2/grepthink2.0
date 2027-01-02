import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AUTH_GRADIENT_PRESET } from '@/lib/classBannerGradients';
import { cssRules } from '@/test/cssRules';
import GradientBackgroundWrapper from '../GradientBackGroundWrapper';

const REDUCED = 'prefers-reduced-motion: reduce';

/** The discs' drifting boxes, as the stylesheet names them: one of each for every disc on the page. */
const drifting = () => {
  const { container } = render(<GradientBackgroundWrapper />);
  return Array.from(container.querySelectorAll('.auth-gradient__across')).flatMap((_, i) => {
    const across = `.auth-gradient__across:nth-child(${i + 1})`;
    return [across, `${across} .auth-gradient__disc`];
  });
};

describe('GradientBackgroundWrapper', () => {
  it("has each of the preset's colours, twice, and is hidden from assistive technology", () => {
    const { container } = render(<GradientBackgroundWrapper />);
    const discs = Array.from(container.querySelectorAll<HTMLElement>('.auth-gradient__disc'));
    const wanted = document.createElement('i');
    const colours = AUTH_GRADIENT_PRESET.particles.map((colour) => {
      wanted.style.color = colour;
      return wanted.style.color;
    });
    expect(discs.map((disc) => disc.style.color)).toEqual([...colours, ...colours]);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('drifts every disc, by transform alone', () => {
    for (const selector of drifting()) {
      const animation = cssRules(selector)[0].getPropertyValue('animation');
      expect(animation, selector).toMatch(/infinite alternate/);
      expect(animation, selector).toMatch(/auth-drift-(across|down)/);
    }
    const frames = Array.from(document.styleSheets)
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .filter((rule) => 'name' in rule && String(rule.name).startsWith('auth-drift-'))
      .flatMap((rule) => Array.from((rule as CSSKeyframesRule).cssRules) as CSSKeyframeRule[]);
    expect(frames).toHaveLength(4);
    for (const { style } of frames) expect(Array.from(style)).toEqual(['transform']);
  });

  it('is paused where it stands under reduced motion, not ended by the cut in index.css', () => {
    for (const selector of drifting()) {
      const [still] = cssRules(selector, REDUCED);
      expect(still.getPropertyValue('animation-play-state'), selector).toBe('paused');
      for (const property of ['animation-duration', 'animation-iteration-count']) {
        expect(still.getPropertyPriority(property), `${selector} ${property}`).toBe('important');
      }
    }
  });
});

describe("the sign-in pages' wrapper", () => {
  // A sign-in page's own copy would load after this one and undo it.
  it('has one rule in all the stylesheets, which grows with a tall card', async () => {
    await Promise.all(Object.values(import.meta.glob('../../**/*.scss')).map((load) => load()));
    const wrappers = cssRules('.pageWrapper');
    expect(wrappers).toHaveLength(1);
    expect(cssRules('.embeddedWrapper')).toHaveLength(1);
    for (const property of ['position', 'height', 'align-items', 'overflow']) {
      expect(wrappers[0].getPropertyValue(property), property).toBe('');
    }
    expect(wrappers[0].getPropertyValue('min-height')).toMatch(/^100d?vh$/);
    expect(cssRules('.pageWrapper > .container')[0].getPropertyValue('margin')).toBe('auto');
  });
});
