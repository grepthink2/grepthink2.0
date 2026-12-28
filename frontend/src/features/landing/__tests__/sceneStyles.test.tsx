import { describe, expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import '../components/spotlights/AiSpotlight';
import '../components/spotlights/ObserveSpotlight';

const sheetOf = (selector: string) =>
  Array.from(document.styleSheets).findIndex((sheet) =>
    Array.from(sheet.cssRules).some((rule) => 'selectorText' in rule && rule.selectorText === selector),
  );

it("loads the stage's shared rules before a scene's own, which override them", () => {
  expect(sheetOf('.stage-card')).toBeGreaterThanOrEqual(0);
  expect(sheetOf('.stage-card')).toBeLessThan(sheetOf('.observe-burnup-card'));
});

const MOTION = 'prefers-reduced-motion: no-preference';

const LOOPS = [
  { selector: '.stage-loop .observe-burnup__done', name: 'observe-burnup-draw' },
  { selector: '.stage-loop .observe-burnup__area', name: 'observe-burnup-fill' },
  { selector: '.stage-loop .ai-plan__item--gap .stage-pill', name: 'ai-arrive' },
  { selector: '.stage-loop .ai-policy__switch--turns::before', name: 'ai-arrive' },
  { selector: '.stage-loop .ai-policy__switch--turns::after', name: 'ai-switch' },
  { selector: '.stage-loop .gt-asst-report__row', name: 'ai-arrive' },
  { selector: '.stage-loop .gt-asst-report__row--review::after', name: 'ai-arrive' },
];

const allRules = (rules: CSSRuleList): CSSRule[] =>
  Array.from(rules).flatMap((rule) => [rule, ...('cssRules' in rule ? allRules((rule as CSSGroupingRule).cssRules) : [])]);

/** Each frame of a @keyframes rule: its offsets and the properties it sets. */
function framesOf(name: string) {
  const rule = Array.from(document.styleSheets)
    .flatMap((sheet) => allRules(sheet.cssRules))
    .find((found) => 'cssRules' in found && (found as CSSKeyframesRule).name === name) as CSSKeyframesRule | undefined;
  return Array.from(rule?.cssRules ?? [], (frame) => {
    const { keyText, style } = frame as CSSKeyframeRule;
    return { offsets: keyText, properties: Array.from(style) };
  });
}

describe("the scenes' moments", () => {
  it.each(LOOPS)('$selector repeats every seven seconds, and waits when its card does', ({ selector, name }) => {
    const loop = cssRules(selector, MOTION).find((rule) => rule.getPropertyValue('animation').includes(name));
    expect(loop?.getPropertyValue('animation')).toMatch(/ 7s .*infinite both var\(--loop-state\)$/);
  });

  it('are paused until their stage is seen and in view', () => {
    expect(cssRules('.stage-loop')[0].getPropertyValue('--loop-state')).toBe('paused');
    expect(cssRules('.is-seen .stage-loop--playing')[0].getPropertyValue('--loop-state')).toBe('running');
  });

  it('play nothing with reduced motion, where the plain rules are the last frame', () => {
    for (const { selector } of LOOPS) {
      expect(cssRules(selector), selector).toHaveLength(0);
      expect(cssRules(selector, 'prefers-reduced-motion: reduce'), selector).toHaveLength(0);
    }
    const plain = ['.observe-burnup__done', '.observe-burnup__area', '.ai-policy__switch--on', '.stage-pill'];
    for (const selector of plain) {
      const [rule] = cssRules(selector);
      for (const property of ['animation', 'opacity', 'stroke-dasharray']) {
        expect(rule.getPropertyValue(property), `${selector} ${property}`).toBe('');
      }
    }
    expect(cssRules('.ai-policy__switch--on::after')[0].getPropertyValue('transform')).toBe('translateX(12px)');
    expect(cssRules('.ai-report-card .gt-asst-report__row--review::after')[0].getPropertyValue('box-shadow')).not.toBe('');
  });

  it('move by transform, opacity and the dash offset alone, and end where they start', () => {
    for (const name of new Set(LOOPS.map((loop) => loop.name))) {
      const frames = framesOf(name);
      expect(frames.length, name).toBeGreaterThan(1);
      expect(frames.some(({ offsets }) => /0%.*100%/.test(offsets)), name).toBe(true);
      for (const property of frames.flatMap((frame) => frame.properties)) {
        expect(['transform', 'opacity', 'stroke-dashoffset'], name).toContain(property);
      }
    }
  });

  it("raises the plan's pills as the rows beside them, with no scale", () => {
    const from = (selector: string) => cssRules(selector, MOTION)[0].getPropertyValue('--from');
    expect(from('.stage-loop .ai-plan__item--gap .stage-pill')).toBe('translateY(var(--gt-travel-sm))');
    expect(from('.stage-loop .ai-plan__item--gap .stage-pill')).toBe(from('.stage-loop .gt-asst-report__row'));
  });
});
