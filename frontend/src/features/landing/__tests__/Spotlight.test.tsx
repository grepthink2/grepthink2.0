import type { ComponentProps, ComponentType } from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { cssRules } from '@/test/cssRules';
import AccountSpotlight from '../components/spotlights/AccountSpotlight';
import AiSpotlight from '../components/spotlights/AiSpotlight';
import BuildSpotlight from '../components/spotlights/BuildSpotlight';
import ObserveSpotlight from '../components/spotlights/ObserveSpotlight';
import Spotlight from '../components/spotlights/Spotlight';

type Props = ComponentProps<typeof Spotlight>;

function renderBand(overrides: Partial<Props> = {}) {
  const props: Props = {
    id: 'demo',
    label: 'Demo feature',
    badge: 'new',
    title: 'Say it with',
    accent: 'one line',
    lead: 'A short paragraph.',
    points: [{ icon: Bell, text: 'First point' }],
    textSide: 'left',
    stageClassName: 'demo-stage',
    children: <div data-testid="stage-child" />,
    ...overrides,
  };
  return render(
    <MemoryRouter>
      <Spotlight {...props} />
    </MemoryRouter>,
  );
}

describe('Spotlight', () => {
  it('is a region named by its heading, with the accent inside the heading', () => {
    renderBand();
    const band = screen.getByRole('region', { name: 'Say it with one line' });
    expect(band).toHaveAttribute('id', 'demo');
    expect(within(band).getByRole('heading', { level: 2 })).toHaveTextContent('Say it with one line');
    expect(within(band).getByRole('listitem')).toHaveTextContent('First point');
  });

  it('shows the badge that the config asks for', () => {
    renderBand({ badge: 'soon' });
    const band = screen.getByRole('region');
    expect(within(band).getByText('Soon')).toBeInTheDocument();
    expect(within(band).queryByText('New')).not.toBeInTheDocument();
  });

  it('shows no badge when the feature has none', () => {
    renderBand({ badge: null });
    const band = screen.getByRole('region');
    expect(within(band).queryByText('New')).not.toBeInTheDocument();
    expect(within(band).queryByText('Soon')).not.toBeInTheDocument();
  });

  it('hides the decorative stage from assistive tech and keeps focus out of it', () => {
    renderBand();
    const stage = screen.getByTestId('stage-child').parentElement;
    expect(stage).toHaveAttribute('aria-hidden', 'true');
    expect(stage).toHaveAttribute('inert');
  });

  it("puts a stage's dots on a sheet under its cards, a preview's too", () => {
    renderBand();
    const stage = screen.getByTestId('stage-child').parentElement!;
    expect(stage.firstElementChild).toHaveClass('spotlight__sheet');
    renderBand({ id: 'later', stage: 'preview', children: <div data-testid="preview-child" /> });
    const preview = screen.getByTestId('preview-child').parentElement!;
    expect(preview).toHaveClass('spotlight__stage--preview');
    expect(preview.firstElementChild).toHaveClass('spotlight__sheet');
  });

  it("gives the preview's tag a ground of its own, over the dots", () => {
    // A plain colour: the stage's tint stays off the tag.
    expect(cssRules('.spotlight__stage--preview::after')[0].getPropertyValue('background')).toBe('rgb(251, 251, 252)');
  });

  it("tints every stage, a preview's too", () => {
    const image = (selector: string) => cssRules(selector)[0].getPropertyValue('background-image');
    expect(image('.spotlight__stage')).toContain('at 60% 40%');
    expect(image('.spotlight--text-right .spotlight__stage--live')).toContain('at 40% 40%');
    // A kind of stage sets its colour alone: the shorthand would take the tint off.
    for (const kind of ['live', 'preview']) {
      const [rule] = cssRules(`.spotlight__stage--${kind}`);
      expect(rule.getPropertyValue('background-color'), kind).not.toBe('');
      expect(rule.cssText, kind).not.toMatch(/background(-image)?:/);
    }
  });

  it("moves the preview's dots faster on a phone, whose page is longer", () => {
    const steps = cssRules('.spotlight__stage', 'max-width: 767px')[0].getPropertyValue('--sheet-steps');
    expect(Number(steps)).toBeGreaterThan(66);
  });

  it('fixes the sheet to the window past a phone, on a screen, where motion is allowed', () => {
    renderBand();
    const sheet = (property: string) =>
      cssRules('.spotlight__sheet')
        .map((rule) => rule.getPropertyValue(property))
        .join('');
    expect(sheet('position')).toBe('absolute');
    expect(sheet('pointer-events')).toBe('none');
    // What cuts the sheet down to the stage: a fixed box is not cut by its holder's overflow.
    expect(sheet('clip-path')).toBe('inset(0px round 28px)');
    const [dots] = cssRules('.spotlight__sheet::before');
    expect(dots.getPropertyValue('position')).toBe('absolute');
    expect(dots.getPropertyValue('background-image')).toContain('radial-gradient(circle');
    expect(dots.getPropertyValue('background-size')).toBe('22px 22px');
    const moving = cssRules('.spotlight__sheet::before', 'prefers-reduced-motion: no-preference');
    expect(moving).toHaveLength(1);
    expect(moving[0].getPropertyValue('position')).toBe('fixed');
    for (const condition of ['screen', 'min-width: 768px']) {
      expect(cssRules('.spotlight__sheet::before', condition)[0], condition).toBe(moving[0]);
    }
    expect(cssRules('.spotlight__stage--live::before')).toHaveLength(0);
  });

  it('renders the staff note and the link when given', () => {
    renderBand({
      aside: { title: 'For TAs and instructors', text: 'Staff detail.' },
      cta: { label: 'Want early access? Get in touch', to: '/contact' },
    });
    expect(screen.getByText('For TAs and instructors')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Want early access\? Get in touch/ })).toHaveAttribute('href', '/contact');
  });

  it('puts the text on the right when asked', () => {
    renderBand({ textSide: 'right' });
    expect(screen.getByRole('region')).toHaveClass('spotlight--text-right');
  });
});

/** Every style rule inside an @media whose query contains `query`, with its selector. */
function rulesUnder(query: string): CSSStyleRule[] {
  const found: CSSStyleRule[] = [];
  const walk = (rules: CSSRuleList, inScope: boolean) => {
    for (const rule of Array.from(rules)) {
      if ('selectorText' in rule) {
        if (inScope) found.push(rule as CSSStyleRule);
      } else if ('cssRules' in rule) {
        const media = 'media' in rule ? (rule as CSSMediaRule).media.mediaText : '';
        walk((rule as CSSGroupingRule).cssRules, inScope || media.includes(query));
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) walk(sheet.cssRules, false);
  return found;
}

const BANDS: Array<{ name: string; Band: ComponentType; stage: string; cards: number }> = [
  { name: 'observe', Band: ObserveSpotlight, stage: '.observe-stage', cards: 3 },
  { name: 'account', Band: AccountSpotlight, stage: '.account-stage', cards: 3 },
  { name: 'build', Band: BuildSpotlight, stage: '.build-stage', cards: 3 },
  { name: 'ai', Band: AiSpotlight, stage: '.ai-stage', cards: 3 },
];

// The canvas's zoom steps: each one's narrowest screen, which the zoomed canvas must fit with 8px
// to spare on each side. Above 767px the stage leaves the phone canvas.
const PHONE_STEPS: Array<[query: string, zoom: number, narrowest: number]> = [
  ['max-width: 767px', 1, 396],
  ['max-width: 395px', 0.9, 360],
  ['max-width: 359px', 0.8, 320],
];

describe('Spotlight stages on tablets and phones', () => {
  it.each(BANDS)('puts every $name card on its stage', ({ Band, stage, cards }) => {
    const { container } = render(
      <MemoryRouter>
        <Band />
      </MemoryRouter>,
    );
    const el = container.querySelector(`.spotlight__stage${stage}`);
    expect(el?.querySelectorAll(':scope > .stage-card')).toHaveLength(cards);
    expect(container.querySelector('.stage-card--mobile, .stage-card--wide-only')).toBeNull();
  });

  it.each(['max-width: 1079px', 'max-width: 767px'])('hides no card and animates none at %s', (query) => {
    const stageRules = rulesUnder(query).filter((rule) => /stage|-card$/.test(rule.selectorText));
    expect(stageRules.length).toBeGreaterThan(0);
    for (const rule of stageRules) {
      expect(rule.style.getPropertyValue('display'), rule.selectorText).not.toBe('none');
      expect(rule.style.getPropertyValue('animation'), rule.selectorText).toBe('');
    }
  });

  it.each(BANDS)('gives the $name stage a fixed height on phones', ({ stage }) => {
    const [rule] = cssRules(stage, 'max-width: 767px');
    expect(rule.getPropertyValue('height')).toMatch(/^\d+px$/);
  });

  it('zooms the phone canvas so it fits the narrowest screen of each step', () => {
    const width = Number.parseFloat(cssRules('.spotlight__stage', 'max-width: 767px')[0].getPropertyValue('width'));
    expect(width).toBeGreaterThan(0);
    for (const [query, zoom, narrowest] of PHONE_STEPS) {
      const rules = cssRules('.spotlight__stage', query).filter((rule) => rule.getPropertyValue('zoom'));
      const actual = rules.length ? Number(rules[0].getPropertyValue('zoom')) : 1;
      expect(actual, query).toBe(zoom);
      expect(width * actual, query).toBeLessThanOrEqual(narrowest - 16);
    }
  });

  it('floats a card once its section is seen, by translate and rotate, where motion is allowed', () => {
    const allowed = 'prefers-reduced-motion: no-preference';
    const [card] = cssRules('.stage-card', allowed);
    expect(card.getPropertyValue('animation-name')).toBe('stage-card-float');
    expect(card.getPropertyValue('animation-iteration-count')).toBe('infinite');
    // Each card in its own time: the first of a stage starts at once, and each one after is further along.
    expect(card.getPropertyValue('animation-duration')).toContain('var(--reveal-step, 0) * 1.5s');
    expect(card.getPropertyValue('animation-delay')).toContain('var(--reveal-step, 0) * -2.3s');
    expect(card.getPropertyValue('animation-play-state')).toBe('paused');
    expect(cssRules('.is-seen .stage-card', allowed)[0].getPropertyValue('animation-play-state')).toBe('running');
    expect(cssRules('.stage-card')[0].getPropertyValue('animation-name')).toBe('');
    const float = Array.from(document.styleSheets)
      .flatMap((styles) => Array.from(styles.cssRules))
      .find((rule) => rule instanceof CSSKeyframesRule && rule.name === 'stage-card-float') as CSSKeyframesRule;
    expect(float.cssText).toContain('translate:');
    expect(float.cssText).toContain('rotate: calc(var(--tilt, 0deg) + 0.6deg)');
    expect(float.cssText).not.toContain('transform');
    expect(cssRules('.stage-swap__before')).toHaveLength(0);
  });

  it('shows the text and the cards at once with reduced motion', () => {
    for (const selector of ['.spotlight__text > *', '.stage-card']) {
      const [rule] = cssRules(selector, 'prefers-reduced-motion');
      expect(rule.getPropertyValue('opacity')).toBe('1');
      expect(rule.getPropertyValue('transform')).toBe('none');
      expect(rule.getPropertyValue('transition')).toBe('none');
    }
  });
});
