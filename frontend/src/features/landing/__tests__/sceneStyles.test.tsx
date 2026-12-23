import { expect, it } from 'vitest';
import '../components/spotlights/ObserveSpotlight';

const sheetOf = (selector: string) =>
  Array.from(document.styleSheets).findIndex((sheet) =>
    Array.from(sheet.cssRules).some((rule) => 'selectorText' in rule && rule.selectorText === selector),
  );

it("loads the stage's shared rules before a scene's own, which override them", () => {
  expect(sheetOf('.stage-card')).toBeGreaterThanOrEqual(0);
  expect(sheetOf('.stage-card')).toBeLessThan(sheetOf('.observe-burnup-card'));
});
