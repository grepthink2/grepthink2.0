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

  it('gives a card no animation of its own', () => {
    expect(cssRules('.is-seen .stage-card')[0].getPropertyValue('animation')).toBe('');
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
