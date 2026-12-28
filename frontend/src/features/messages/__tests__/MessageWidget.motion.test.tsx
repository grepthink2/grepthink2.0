import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const inbox = vi.hoisted(() => ({ conversations: [], loading: false, error: null, refetch: () => Promise.resolve(), loadCount: 1 }));
const unread = vi.hoisted(() => ({ total: 0 }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('../hooks/useConversations', () => ({ useConversations: () => inbox }));
vi.mock('../hooks/useUnreadTotal', () => ({ useUnreadTotal: () => unread.total }));
// The panel's code comes when the test says so: a slow line.
const line = vi.hoisted(() => ({ ready: Promise.resolve() as Promise<void> }));
vi.mock('../components/MessageWidgetPanel', async (importOriginal) => {
  await line.ready;
  return importOriginal();
});

function Links() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate('/app/messages')}>Messages page</button>
      <button type="button" onClick={() => navigate('/app/home')}>Home</button>
    </>
  );
}
async function renderWidget() {
  // Loaded anew, so that each test opens it for the first time.
  vi.resetModules();
  const { MessageWidget } = await import('../components/MessageWidget');
  const ui = <MemoryRouter initialEntries={['/app/home']}><MessageWidget /><Links /></MemoryRouter>;
  const { rerender } = render(ui);
  return () => rerender(<MemoryRouter initialEntries={['/app/home']}><MessageWidget /><Links /></MemoryRouter>);
}
const tab = () => screen.getByRole('button', { name: /^Open messages/ });
const chat = () => screen.findByRole('dialog', { name: 'Messages' });

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  unread.total = 0;
  line.ready = Promise.resolve();
  motion = stubMotion();
});
afterEach(() => {
  motion.restore();
});

describe('the chat window', () => {
  it('waits for its code with the tab in place, then settles with focus in it as the tab fades', async () => {
    const code = deferred<void>();
    line.ready = code.promise;
    await renderWidget();
    const opener = tab();
    await userEvent.click(opener);
    expect(opener).toHaveAttribute('aria-busy', 'true');
    expect(opener).not.toHaveClass('message-widget--leaving');

    await act(async () => code.resolve());
    const dialog = await chat();
    expect(dialog).toHaveClass('message-widget--arriving');
    expect(dialog).toHaveFocus();
    expect(opener).toHaveAttribute('inert');
    await motion.finish();
    expect(opener).not.toBeInTheDocument();
  });

  it('leaves focus where the person has moved it while the code loaded', async () => {
    const code = deferred<void>();
    line.ready = code.promise;
    await renderWidget();
    await userEvent.click(tab());
    screen.getByText('Home').focus();
    await act(async () => code.resolve());
    await chat();
    expect(screen.getByText('Home')).toHaveFocus();
  });

  it('goes back down inert, still full, with focus on the tab, and opens again as it leaves', async () => {
    await renderWidget();
    await userEvent.click(tab());
    const dialog = await chat();
    await motion.finish();
    await userEvent.click(screen.getByRole('button', { name: 'Minimize' }));
    expect(dialog).toHaveAttribute('inert');
    expect(dialog).toHaveClass('message-widget--leaving');
    expect(dialog).toHaveTextContent('No conversations yet');
    expect(tab()).toHaveFocus();

    await userEvent.click(tab());
    expect(dialog).not.toHaveAttribute('inert');
    expect(dialog).toHaveFocus();
    await motion.finish();
    await userEvent.click(screen.getByRole('button', { name: 'Minimize' }));
    await motion.finish();
    expect(dialog).not.toBeInTheDocument();
  });

  it('is there with no move, and takes no focus, on the way back from the Messages page', async () => {
    await renderWidget();
    await userEvent.click(tab());
    await chat();
    await userEvent.click(screen.getByText('Messages page'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(screen.getByText('Home'));
    const dialog = await chat();
    expect(dialog).not.toHaveClass('message-widget--arriving');
    expect(screen.getByText('Home')).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^Open messages/ })).toBeNull();
  });
});

it('fades the tab’s unread count in and out, and says it in the tab’s name', async () => {
  const again = await renderWidget();
  unread.total = 120;
  again();
  expect(tab()).toHaveAccessibleName('Open messages, 120 unread');
  const count = tab().querySelector('.gt-unread')!;
  expect(count).toHaveClass('gt-unread--arriving');
  unread.total = 0;
  again();
  expect(tab()).toHaveAccessibleName('Open messages');
  expect(count).toHaveClass('gt-unread--leaving');
  await motion.finish();
  expect(count).not.toBeInTheDocument();
});
