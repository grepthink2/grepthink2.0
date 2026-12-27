import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StatTooltip from '../StatTooltip';

/** A 1000 by 600 window, a trigger at `at`, and a bubble of 200 by 40: jsdom lays nothing out. */
const WINDOW = { width: 1000, height: 600 };
const BUBBLE = { width: 200, height: 40 };
let at = { left: 400, top: 300 };

beforeEach(() => {
  at = { left: 400, top: 300 };
  vi.stubGlobal('innerHeight', WINDOW.height);
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(WINDOW.width);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(BUBBLE.width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(BUBBLE.height);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(at.left, at.top, 60, 20));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const bubble = () => screen.queryByRole('tooltip');
const place = () => {
  const el = screen.getByRole('tooltip');
  return {
    left: parseFloat(el.style.left),
    top: parseFloat(el.style.top),
    arrow: parseFloat(el.style.getPropertyValue('--stat-tooltip-arrow')),
    side: el.dataset.side,
  };
};

describe('StatTooltip — where it sits', () => {
  const openAt = (left: number, top: number) => {
    at = { left, top };
    render(<StatTooltip label="Counts students">Roster Count</StatTooltip>);
    fireEvent.pointerEnter(screen.getByText('Roster Count'), { pointerType: 'mouse' });
    return place();
  };

  it('centres over its trigger when there is room', () => {
    expect(openAt(400, 300)).toEqual({ left: 330, top: 252, arrow: 100, side: 'top' });
  });

  it('stays inside the left edge, with the arrow still on the trigger', () => {
    expect(openAt(10, 300)).toMatchObject({ left: 8, arrow: 32 }); // the trigger's middle is at 40
  });

  it('stays inside the right edge, with the arrow still on the trigger', () => {
    expect(openAt(930, 300)).toMatchObject({ left: 792, arrow: 168 }); // the middle is at 960
  });

  it('opens under a trigger at the top of the window', () => {
    expect(openAt(400, 5)).toMatchObject({ top: 33, side: 'bottom' });
  });

  it('opens over a trigger at the bottom of the window', () => {
    expect(openAt(400, 575)).toMatchObject({ top: 527, side: 'top' });
  });

  it('follows its trigger as the page scrolls, and closes once the trigger has left the window', () => {
    openAt(400, 300);
    at = { left: 400, top: 200 };
    fireEvent.scroll(window);
    expect(place().top).toBe(152);
    at = { left: 400, top: -100 };
    fireEvent.scroll(window);
    expect(bubble()).not.toBeInTheDocument();
  });
});

describe('StatTooltip — opening and closing', () => {
  it('opens on hover and closes when the mouse leaves', async () => {
    const user = userEvent.setup();
    render(<StatTooltip label="Scrum Master"><i>SM</i></StatTooltip>);
    await user.hover(screen.getByText('SM'));
    expect(bubble()).toHaveTextContent('Scrum Master');
    await user.unhover(screen.getByText('SM'));
    expect(bubble()).not.toBeInTheDocument();
  });

  it('opens on keyboard focus, describes its trigger, and closes on blur', async () => {
    const user = userEvent.setup();
    render(<><StatTooltip label="Counts students">Roster Count</StatTooltip><button>Next</button></>);
    await user.tab();
    expect(screen.getByText('Roster Count')).toHaveFocus();
    expect(screen.getByText('Roster Count')).toHaveAccessibleDescription('Counts students');
    await user.tab();
    expect(bubble()).not.toBeInTheDocument();
  });

  /** jsdom calls every focus visible; a browser does not after a click. */
  const focusVisible = (visible: boolean) => {
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':focus-visible' ? visible && this === document.activeElement : matches.call(this, selector);
    });
  };

  it('closes when the mouse leaves after a click, and stays closed when the window gets its focus back', async () => {
    focusVisible(false);
    const user = userEvent.setup();
    render(<StatTooltip label="Beacon" buttonLabel="1 project">1</StatTooltip>);
    const button = screen.getByRole('button', { name: '1 project' });
    await user.click(button);
    expect(button).toHaveFocus();
    expect(bubble()).toBeInTheDocument();
    await user.unhover(button);
    expect(bubble()).not.toBeInTheDocument();
    fireEvent.blur(button);
    fireEvent.focus(button);
    expect(bubble()).not.toBeInTheDocument();
  });

  it('keeps the bubble a keyboard opened when a mouse passes over', async () => {
    focusVisible(true);
    const user = userEvent.setup();
    render(<StatTooltip label="Beacon" buttonLabel="1 project">1</StatTooltip>);
    await user.tab();
    await user.hover(screen.getByRole('button'));
    await user.unhover(screen.getByRole('button'));
    expect(bubble()).toBeInTheDocument();
  });

  it('closes on Esc without telling a dialog around it', async () => {
    const user = userEvent.setup();
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    render(<StatTooltip label="Counts students">Roster Count</StatTooltip>);
    await user.tab();
    outer.mockClear();
    await user.keyboard('{Escape}');
    expect(bubble()).not.toBeInTheDocument();
    expect(outer).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(outer).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', outer);
  });

  it('opens on a tap, and closes on a second tap or one elsewhere', async () => {
    const user = userEvent.setup();
    render(<><StatTooltip label="Beacon" buttonLabel="1 project">1</StatTooltip><p>Elsewhere</p></>);
    const button = screen.getByRole('button', { name: '1 project' });
    const tap = (target: Element) => user.pointer({ keys: '[TouchA]', target });
    await tap(button);
    expect(bubble()).toHaveTextContent('Beacon');
    await tap(button);
    expect(bubble()).not.toBeInTheDocument();
    await tap(button);
    expect(bubble()).toBeInTheDocument();
    await tap(screen.getByText('Elsewhere'));
    expect(bubble()).not.toBeInTheDocument();
  });

  it('reopens from a focused button with Enter after Esc', async () => {
    const user = userEvent.setup();
    render(<StatTooltip label="Beacon" buttonLabel="1 project">1</StatTooltip>);
    await user.tab();
    await user.keyboard('{Escape}');
    expect(bubble()).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(bubble()).toBeInTheDocument();
  });

  it('adds no tab stop inside another control, whose name takes its text', async () => {
    const user = userEvent.setup();
    render(<button>Ava <StatTooltip label="1st Preference" focusable={false}><span>5/5</span></StatTooltip></button>);
    const row = screen.getByRole('button', { name: 'Ava 5/5 1st Preference' });
    await user.tab();
    expect(row).toHaveFocus();
    await user.tab();
    expect(document.body).toHaveFocus();
    await user.hover(screen.getByText('5/5'));
    expect(bubble()).toHaveTextContent('1st Preference');
  });
});
