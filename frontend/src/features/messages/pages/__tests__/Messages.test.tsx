import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiConversationSummary, ApiMessage } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';
import { Where } from '@/test/Where';

const mocks = vi.hoisted(() => ({
  getConversations: vi.fn(),
  getMessages: vi.fn(),
  sendMessage: vi.fn(),
  deleteConversation: vi.fn(() => Promise.resolve()),
  markConversationRead: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/api', () => ({ api: mocks }));
vi.mock('@/lib/auth', () => {
  const auth = { user: { id: 'me' }, session: { user: { id: 'me' }, access_token: 'token' } };
  return { useAuth: () => auth };
});
vi.mock('@/lib/supabaseClient', async () => ({ supabase: (await import('../../__tests__/fakeRealtime')).supabase }));

import { resetRealtime } from '../../__tests__/fakeRealtime';
import { ConversationsProvider } from '../../hooks/useConversations';
import Messages from '../Messages';

const dm = (id: string, peer: string, name: string): ApiConversationSummary => ({
  id, type: 'dm', project_id: null, team_name: null, participants: [],
  other_user: { id: peer, email: `${peer}@ucsc.edu`, name }, last_message: null, unread_count: 0,
  other_user_last_read_at: null, can_send: true, last_message_at: null,
});
const inbox = { conversations: [dm('c1', 'u2', 'Sam Lee'), dm('c2', 'u3', 'Bo Park')] };

function renderAt(address: string) {
  render(
    <MemoryRouter initialEntries={[address]}>
      <ConversationsProvider>
        <Routes>
          <Route path="/app/messages" element={<Messages />} />
          <Route path="/app/messages/compose" element={<Messages />} />
          <Route path="/app/messages/:conversationId" element={<Messages />} />
        </Routes>
        <Where />
      </ConversationsProvider>
    </MemoryRouter>,
  );
}

const row = (name: string) => within(screen.getByRole('complementary')).findByRole('button', { name: new RegExp(`^${name}`) });
const box = () => screen.getByPlaceholderText('Send a message...');
// By its label: the stylesheet shows it on phones only.
const back = () => screen.getByLabelText('Back to conversations');
const where = () => screen.getByTestId('where');

beforeEach(() => {
  resetRealtime();
  mocks.getConversations.mockReset().mockResolvedValue(inbox);
  mocks.sendMessage.mockReset();
  mocks.getMessages.mockReset().mockImplementation((id: string) => Promise.resolve({
    messages: [{ id: `${id}-1`, sender_id: id === 'c1' ? 'u2' : 'u3', body: `First in ${id}`, created_at: '2026-10-11T12:00:00Z' }],
    next_cursor: null,
  }));
});

describe('the Messages page', () => {
  it('opens the conversation of the row chosen, and Back returns to the list', async () => {
    renderAt('/app/messages');
    expect(screen.getByText('Select a conversation to start reading.')).toBeInTheDocument();
    await userEvent.click(await row('Bo Park'));
    expect(where()).toHaveTextContent(/^\/app\/messages\/c2$/);
    expect(await screen.findByText('First in c2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bo Park' })).toBeInTheDocument();
    await userEvent.click(back());
    expect(where()).toHaveTextContent(/^\/app\/messages$/);
    expect(screen.getByText('Select a conversation to start reading.')).toBeInTheDocument();
  });

  it('goes back to the list when the open conversation is deleted', async () => {
    renderAt('/app/messages/c2');
    await screen.findByText('First in c2');
    mocks.getConversations.mockResolvedValue({ conversations: [inbox.conversations[0]] });
    await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Conversation actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this conversation?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Select a conversation to start reading.')).toBeInTheDocument();
    expect(where()).toHaveTextContent(/^\/app\/messages$/);
    expect(mocks.deleteConversation).toHaveBeenCalledExactlyOnceWith('c2');
    expect(screen.queryByText('Bo Park')).toBeNull();
  });

  it('never says the open conversation is not found as it is deleted, and folds its row after the dialog', async () => {
    const motion = stubMotion();
    try {
      renderAt('/app/messages/c2');
      await screen.findByText('First in c2');
      let notFound = false;
      const watch = new MutationObserver(() => { notFound ||= screen.queryByText('Conversation not found.') !== null; });
      watch.observe(document.body, { childList: true, subtree: true, characterData: true });
      mocks.getConversations.mockResolvedValue({ conversations: [inbox.conversations[0]] });
      await userEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Conversation actions' }));
      await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
      const dialog = await screen.findByRole('alertdialog');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(dialog).toHaveAttribute('inert'));
      const gone = within(screen.getByRole('complementary')).getByText('Bo Park');
      expect(gone.closest('[inert]')).toBeNull();
      expect(where()).toHaveTextContent(/^\/app\/messages\/c2$/);

      await motion.finish();
      expect(where()).toHaveTextContent(/^\/app\/messages$/);
      expect(gone.closest('[inert]')).not.toBeNull();
      await motion.finish();
      expect(gone).not.toBeInTheDocument();
      expect(within(screen.getByRole('complementary')).getByText('Sam Lee')).toBeInTheDocument();
      watch.disconnect();
      expect(notFound).toBe(false);
    } finally {
      motion.restore();
    }
  });

  it('waits for the inbox before it says a conversation is not there', async () => {
    const loaded = deferred<typeof inbox>();
    mocks.getConversations.mockReturnValueOnce(loaded.promise);
    renderAt('/app/messages/gone');
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText('Conversation not found.')).toBeNull();
    await act(async () => loaded.resolve(inbox));
    expect(screen.getByText('Conversation not found.')).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(mocks.getMessages).not.toHaveBeenCalled();
  });

  it('opens a new conversation on its first message', async () => {
    renderAt('/app/messages/compose?to=u5&name=Kim%20Cho');
    expect(screen.getByRole('heading', { name: 'Kim Cho' })).toBeInTheDocument();
    await screen.findByText('Sam Lee');
    mocks.getConversations.mockResolvedValue({ conversations: [dm('c5', 'u5', 'Kim Cho'), ...inbox.conversations] });
    mocks.sendMessage.mockResolvedValueOnce({
      conversation_id: 'c5', message: { id: 'c5-1', sender_id: 'me', body: 'First in c5', created_at: '2026-10-11T12:00:00Z' },
    });
    await userEvent.type(box(), 'First in c5{Enter}');
    expect(await screen.findByText('First in c5')).toBeInTheDocument();
    expect(where()).toHaveTextContent(/^\/app\/messages\/c5$/);
    expect(mocks.sendMessage).toHaveBeenCalledExactlyOnceWith({ toUserId: 'u5', body: 'First in c5' });
    expect(box()).toHaveValue('');
  });

  it('keeps what is typed, and a message still sending, with the conversation it was written in', async () => {
    const answer = deferred<{ conversation_id: string; message: ApiMessage }>();
    mocks.sendMessage.mockReturnValueOnce(answer.promise);
    renderAt('/app/messages/c1');
    await screen.findByText('First in c1');
    await userEvent.type(box(), 'Only for Sam{Enter}');
    await userEvent.click(await row('Bo Park'));
    await screen.findByText('First in c2');
    await userEvent.type(box(), 'Half a note to Bo');
    await act(async () => answer.reject(new Error('Request failed with status 503')));
    expect(screen.queryByText('Only for Sam')).toBeNull();
    expect(box()).toHaveValue('Half a note to Bo');

    // The list in between closes the thread; the text outlives it.
    await userEvent.click(back());
    await userEvent.click(await row('Sam Lee'));
    await waitFor(() => expect(box()).toHaveValue('Only for Sam'));
    await userEvent.click(await row('Bo Park'));
    await waitFor(() => expect(box()).toHaveValue('Half a note to Bo'));
  });
});
