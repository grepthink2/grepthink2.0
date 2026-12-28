import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { BrowserRouter, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClassRole } from '@/lib/api';
import { OPEN_CREATE_CLASS_EVENT, OPEN_JOIN_CLASS_EVENT } from '@/lib/openClassDialogs';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';
import { Where } from '@/test/Where';

const state = vi.hoisted(() => ({
  role: 'student' as ClassRole | null | undefined,
  selectedClass: { name: 'CSE 115A' } as { name: string } | null,
  canCreateClasses: false,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ canCreateClasses: state.canCreateClasses }) }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: state.selectedClass }),
  useSelectedClassRole: () => state.role,
}));
vi.mock('../content', async () => ({ helpContent: (await import('./fixture')).fixture }));

import HelpCenterPage from '../pages/HelpCenterPage';

let goBack = () => {};
function BrowserBack() {
  const navigate = useNavigate();
  useEffect(() => {
    goBack = () => void navigate(-1);
  });
  return <button type="button" onClick={() => navigate(-1)}>Browser back</button>;
}

const page = (path: string) => (
  <MemoryRouter initialEntries={['/app/home', path]}>
    <Routes>
      <Route path="/app/help-center/:guideId?" element={<HelpCenterPage />} />
      <Route path="*" element={null} />
    </Routes>
    <Where />
    <BrowserBack />
  </MemoryRouter>
);
const show = (path = '/app/help-center') => render(page(path));

const address = () => screen.getByTestId('where').textContent;
const card = (title: string) => screen.getByRole('button', { name: new RegExp(title) });
const player = (title: string) => screen.findByRole('dialog', { name: title });
const sentence = (text: string) => screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === text);
/** The page's cards, by their names and in order, and no others. */
const expectCards = (names: string[]) => {
  const cards = screen.getAllByRole('heading', { level: 4 }).map((h) => within(h).getByRole('button'));
  expect(cards).toHaveLength(names.length);
  names.forEach((name, i) => expect(cards[i]).toHaveAccessibleName(name));
};

beforeEach(() => {
  state.role = 'student';
  state.selectedClass = { name: 'CSE 115A' };
  state.canCreateClasses = false;
});

describe('the list', () => {
  it("shows one role's guides, and whose they are", () => {
    show();
    expectCards(['Step 1: Join your class', 'Step 2: Submit a TSR', 'Message someone']);
    expect(screen.getByText('Student · CSE 115A')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Start here' })).getAllByRole('listitem')).toHaveLength(2);
    expect(within(screen.getByRole('region', { name: 'Everything else' })).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaves out a part with no guides', () => {
    state.role = 'ta';
    show();
    expectCards(['Step 1: Set your meeting']);
    expect(screen.queryByText('Everything else')).toBeNull();
  });

  it('follows the account with no class selected', () => {
    state.role = null;
    state.selectedClass = null;
    state.canCreateClasses = true;
    show();
    expectCards(['Step 1: Create a class']);
    expect(screen.getByText('Instructor')).toBeInTheDocument();
  });

  it("is a skeleton with nobody's guides until the role is known, then opens the guide in the address", async () => {
    state.role = undefined;
    const { rerender } = show('/app/help-center/report');
    expect(screen.getByText('Loading guides')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
    expect(screen.queryByText(/Student/)).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    state.role = 'student';
    // A new element, or React would skip the page.
    rerender(page('/app/help-center/report'));
    expect(await player('Submit a TSR')).toBeInTheDocument();
    expect(screen.queryByText('Loading guides')).toBeNull();
  });

  it('links to Contact in a new tab', () => {
    show();
    const link = screen.getByRole('link', { name: 'Contact us (opens in a new tab)' });
    expect(link).toHaveAttribute('href', '/contact');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });
});

describe('a guide', () => {
  it('opens from its card, on its first step, with focus on the sentence', async () => {
    show();
    card('Submit a TSR').focus();
    await userEvent.keyboard('{Enter}');
    expect(await player('Submit a TSR')).toBeInTheDocument();
    expect(address()).toBe('/app/help-center/report');
    await waitFor(() => expect(sentence('Step 1 of 3. Press Start on the TSR.')).toHaveFocus());
    expect(screen.getByText('Start', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.getByRole('figure')).toHaveTextContent('Picture of Place one');
  });

  it.each([
    ['2', 'Step 2 of 3. Move the sliders.'],
    ['9', 'Step 3 of 3. Scrum masters only. Rate the week.'],
  ])('opens from an address at its step, one past the end at the last: %s', async (step, text) => {
    show(`/app/help-center/report?step=${step}`);
    await player('Submit a TSR');
    expect(sentence(text)).toBeInTheDocument();
  });

  it.each(['meet', 'unwritten', 'nothing'])('opens nothing, and says nothing, for an id that is not the reader\'s: %s', (id) => {
    show(`/app/help-center/${id}`);
    expect(screen.queryByRole('dialog')).toBeNull();
    expectCards(['Step 1: Join your class', 'Step 2: Submit a TSR', 'Message someone']);
  });

  it('goes on with Next and back with Back, focus following to each sentence', async () => {
    show('/app/help-center/report');
    await player('Submit a TSR');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(address()).toBe('/app/help-center/report?step=2');
    expect(sentence('Step 2 of 3. Move the sliders.')).toHaveFocus();
    expect(sentence('Step 2 of 3. Move the sliders.')).toHaveClass('gt-guide-player__sentence--next');
    expect(screen.getByRole('figure')).toHaveTextContent('Picture of Place two');
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(address()).toBe('/app/help-center/report');
    expect(sentence('Step 1 of 3. Press Start on the TSR.')).toHaveFocus();
    expect(sentence('Step 1 of 3. Press Start on the TSR.')).toHaveClass('gt-guide-player__sentence--back');
    expect(screen.getByRole('figure')).toHaveTextContent('Picture of Place one');
  });

  it('goes with the arrow keys, no further than its ends, and leaves a browser shortcut alone', async () => {
    show('/app/help-center/report');
    await player('Submit a TSR');
    await waitFor(() => expect(sentence('Step 1 of 3. Press Start on the TSR.')).toHaveFocus());
    await userEvent.keyboard('{ArrowLeft}');
    expect(address()).toBe('/app/help-center/report');
    await userEvent.keyboard('{Alt>}{ArrowRight}{/Alt}');
    expect(address()).toBe('/app/help-center/report');
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(address()).toBe('/app/help-center/report?step=3');
    expect(sentence('Step 3 of 3. Scrum masters only. Rate the week.')).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(address()).toBe('/app/help-center/report?step=2');
  });

  it('makes "Take me there" the primary button on the last step, where Next is Done', async () => {
    show('/app/help-center/chat');
    await player('Message someone');
    const there = () => screen.getByRole('button', { name: 'Take me there: Messages' });
    expect(there()).toHaveClass('gt-button--outline');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(there()).toHaveClass('gt-button--primary');
    expect(screen.getByRole('button', { name: 'Done' })).toHaveClass('gt-button--outline');
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  it.each([
    ['Done', () => userEvent.click(screen.getByRole('button', { name: 'Done' }))],
    ['the ×', () => userEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Esc', () => userEvent.keyboard('{Escape}')],
    ["the browser's Back", () => act(async () => goBack())],
  ])('closes with %s, and gives focus back to its card', async (_how, close) => {
    show();
    await userEvent.click(card('Message someone'));
    await player('Message someone');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await close();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(address()).toBe('/app/help-center');
    expect(card('Message someone')).toHaveFocus();
  });

  it('gives focus to its card when it was opened from its address', async () => {
    show('/app/help-center/chat');
    await player('Message someone');
    await userEvent.keyboard('{Escape}');
    expect(card('Message someone')).toHaveFocus();
  });

  it('closed, leaves nothing to go back through: Back leaves the page', async () => {
    show();
    for (let i = 0; i < 2; i++) {
      await userEvent.click(card('Message someone'));
      await player('Message someone');
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      await userEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(address()).toBe('/app/help-center');
    }
    await userEvent.click(screen.getByText('Browser back'));
    expect(address()).toBe('/app/home');
  });

  it('goes back once for two presses in a row, before the browser has gone back', async () => {
    window.history.replaceState(null, '', '/app/home');
    window.history.pushState(null, '', '/app/help-center');
    render(
      <BrowserRouter>
        <Routes>
          <Route path="/app/help-center/:guideId?" element={<HelpCenterPage />} />
          <Route path="*" element={null} />
        </Routes>
        <Where />
      </BrowserRouter>,
    );
    await userEvent.click(card('Message someone'));
    await player('Message someone');
    const go = vi.spyOn(window.history, 'go');
    const close = screen.getByRole('button', { name: 'Close' });
    fireEvent.click(close);
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(address()).toBe('/app/help-center');
    // Counted here: jsdom drops the second one, and a browser does not.
    expect(go.mock.calls).toEqual([[-1]]);
    go.mockRestore();
  });

  it('nothing in its picture is reached', async () => {
    show('/app/help-center/chat');
    await player('Message someone');
    expect(screen.queryByRole('button', { name: /Drawn/ })).toBeNull();
    expect(screen.getByText('Drawn Place one').closest('[inert]')).not.toBeNull();
  });

  describe('with motion', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => { motion = stubMotion(); });
    afterEach(() => motion.restore());

    it('keeps its step while it leaves, and opens again from neither side', async () => {
      show();
      await userEvent.click(card('Message someone'));
      await player('Message someone');
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      await userEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(address()).toBe('/app/help-center');
      expect(sentence('Step 2 of 2. Press New.')).toBeInTheDocument();
      await motion.finish();
      expect(screen.queryByRole('dialog')).toBeNull();
      await userEvent.click(card('Message someone'));
      expect(sentence('Step 1 of 2. Open Messages.').className).toBe('gt-guide-player__sentence');
    });
  });
});

describe('"Take me there"', () => {
  const asked: string[] = [];
  const heard = (event: Event) => {
    // What the reader sees as the dialog is asked for.
    asked.push(`${event.type} at ${address()}`);
  };
  beforeEach(() => {
    asked.length = 0;
    for (const type of [OPEN_JOIN_CLASS_EVENT, OPEN_CREATE_CLASS_EVENT]) window.addEventListener(type, heard);
  });
  afterEach(() => {
    for (const type of [OPEN_JOIN_CLASS_EVENT, OPEN_CREATE_CLASS_EVENT]) window.removeEventListener(type, heard);
  });

  it('opens a page, and Back comes back to the step', async () => {
    show('/app/help-center/report?step=2');
    await player('Submit a TSR');
    await userEvent.click(screen.getByRole('button', { name: 'Take me there: Assignments' }));
    expect(address()).toBe('/app/assignments');
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(screen.getByText('Browser back'));
    expect(address()).toBe('/app/help-center/report?step=2');
    expect(asked).toEqual([]);
  });

  it('closes the guide, then asks for its dialog, once', async () => {
    show();
    await userEvent.click(card('Join your class'));
    await player('Join your class');
    await userEvent.click(screen.getByRole('button', { name: 'Take me there: Join Class' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(asked).toEqual([`${OPEN_JOIN_CLASS_EVENT} at /app/help-center`]);
    // Where the dialog gives focus back to.
    expect(card('Join your class')).toHaveFocus();
    await userEvent.click(card('Join your class'));
    await player('Join your class');
    await userEvent.keyboard('{Escape}');
    expect(asked).toHaveLength(1);
  });

  it('asks for Create Class', async () => {
    state.role = 'instructor';
    show('/app/help-center/create');
    await player('Create a class');
    await userEvent.click(screen.getByRole('button', { name: 'Take me there: Create Class' }));
    expect(asked).toEqual([`${OPEN_CREATE_CLASS_EVENT} at /app/help-center`]);
  });
});

it('on a phone, the Contact link is a touch target', () => {
  show();
  expect(cssRules('.gt-help-center__contact', 'max-width: 767px')[0].minHeight).toBe('44px');
});
