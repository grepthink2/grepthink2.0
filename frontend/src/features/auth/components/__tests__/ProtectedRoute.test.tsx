import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiConversationSummary } from '@/lib/api';
import { deferred } from '@/test/deferred';

const state = vi.hoisted(() => ({
  value: { session: null as unknown, user: null as unknown, loading: false, needsRole: false },
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => state.value }));
const api = vi.hoisted(() => ({
  getConversations: vi.fn(),
  getMessages: vi.fn(),
  sendMessage: vi.fn(),
  markConversationRead: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/supabaseClient', async () => ({
  supabase: (await import('@features/messages/__tests__/fakeRealtime')).supabase,
}));

import { resetRealtime } from '@features/messages/__tests__/fakeRealtime';
import { ConversationsProvider } from '@features/messages/hooks/useConversations';
import Messages from '@features/messages/pages/Messages';
import { ProtectedRoute } from '../ProtectedRoute';

function LoginPage() {
  const from = (useLocation().state as { from?: string } | null)?.from;
  return <p>login page{from ? `, back to ${from}` : ''}</p>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/app/projects/:id/board" element={<p>the board</p>} />
        </Route>
        <Route path="/select" element={<p>role picker</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/app/home" element={<p>the app</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProtectedRoute', () => {
  beforeEach(() => {
    state.value = { session: null, user: null, loading: false, needsRole: false };
  });

  it('sends a visitor with no session to the login page', () => {
    renderAt('/app/home');
    expect(screen.getByText('login page, back to /app/home')).toBeInTheDocument();
  });

  it('keeps the query string and hash of the page it sends to the login page', () => {
    renderAt('/app/projects/p1/board?view=burnup&sprint=s2#top');
    expect(
      screen.getByText('login page, back to /app/projects/p1/board?view=burnup&sprint=s2#top'),
    ).toBeInTheDocument();
  });

  it('lets a signed-in user with a role into the app', () => {
    state.value = { session: { user: { id: 'u1' } }, user: { id: 'u1' }, loading: false, needsRole: false };
    renderAt('/app/home');
    expect(screen.getByText('the app')).toBeInTheDocument();
  });

  it('sends a signed-in user who has not picked a role to the role picker', () => {
    // A Google signup has a session and a profile row but no role until they choose one;
    // every role-gated endpoint would answer 403 for them inside the app.
    state.value = { session: { user: { id: 'u1' } }, user: { id: 'u1' }, loading: false, needsRole: true };
    renderAt('/app/home');
    expect(screen.getByText('role picker')).toBeInTheDocument();
  });

  it('waits while the session or the role is still being resolved', () => {
    state.value = { session: null, user: null, loading: true, needsRole: false };
    renderAt('/app/home');
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });
});

describe('ProtectedRoute when the session changes in place', () => {
  const signIn = (id: string, access_token: string) => {
    state.value = { session: { user: { id }, access_token }, user: { id }, loading: false, needsRole: false };
  };

  const formPage = () => (
    <MemoryRouter initialEntries={['/app/form']}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/app/form" element={<textarea aria-label="Note" />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

  it('starts the page afresh for another account', async () => {
    signIn('u1', 'token-1');
    const { rerender } = render(formPage());
    await userEvent.type(screen.getByLabelText('Note'), 'from the first');
    signIn('u2', 'token-2');
    rerender(formPage());
    expect(screen.getByLabelText('Note')).toHaveValue('');
  });

  it('keeps the page as it is when the same person’s token is renewed', async () => {
    signIn('u1', 'token-1');
    const { rerender } = render(formPage());
    await userEvent.type(screen.getByLabelText('Note'), 'half written');
    signIn('u1', 'token-2');
    rerender(formPage());
    expect(screen.getByLabelText('Note')).toHaveValue('half written');
  });

  it('keeps a message that fails late out of the next account’s box in a channel both are in', async () => {
    resetRealtime();
    const channel: ApiConversationSummary = {
      id: 'c1', type: 'team_members', project_id: 'p1', team_name: 'Trailhead', participants: [], other_user: null,
      last_message: null, unread_count: 0, other_user_last_read_at: null, can_send: true, last_message_at: null,
    };
    api.getConversations.mockResolvedValue({ conversations: [channel] });
    api.getMessages.mockResolvedValue({ messages: [], next_cursor: null });
    const answer = deferred<never>();
    api.sendMessage.mockReturnValueOnce(answer.promise);
    const messagesPage = () => (
      <MemoryRouter initialEntries={['/app/messages/c1']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/app/messages/:conversationId?" element={<ConversationsProvider><Messages /></ConversationsProvider>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    const box = () => screen.findByPlaceholderText('Send a message...');

    signIn('u1', 'token-1');
    const { rerender } = render(messagesPage());
    await userEvent.type(await box(), 'from the first{Enter}');
    expect(api.sendMessage).toHaveBeenCalledExactlyOnceWith({ conversationId: 'c1', body: 'from the first' });
    signIn('u2', 'token-2');
    rerender(messagesPage());
    await box();
    await act(async () => answer.reject(new Error('Request failed with status 503')));
    expect(await box()).toHaveValue('');

    // Leaving and opening the channel again reads the kept text, where a late one would show.
    await userEvent.click(screen.getByLabelText('Back to conversations'));
    expect(screen.queryByPlaceholderText('Send a message...')).toBeNull();
    await userEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: /^Trailhead/ }));
    expect(await box()).toHaveValue('');
  });
});
