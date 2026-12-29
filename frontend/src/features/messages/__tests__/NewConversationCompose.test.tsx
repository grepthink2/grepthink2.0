import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiMessage } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { Where } from '@/test/Where';

const sendMessage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ api: { sendMessage } }));
const inbox = vi.hoisted(() => {
  const drafts = new Map<string, string>();
  return {
    drafts,
    refetch: vi.fn(),
    draftOf: (id: string) => drafts.get(id) ?? '',
    keepDraft: (id: string, text: string) => { drafts.set(id, text); },
  };
});
vi.mock('../hooks/useConversations', () => ({ useConversations: () => inbox }));

import { NewConversationCompose } from '../components/NewConversationCompose';

const SAM = '/app/messages/compose?to=u2&name=Sam%20Lee';
const BO = '/app/messages/compose?to=u3&name=Bo%20Park';

function renderAt(address: string) {
  render(
    <MemoryRouter initialEntries={[address]}>
      <Link to={SAM}>Write to Sam</Link>
      <Link to={BO}>Write to Bo</Link>
      <Routes>
        <Route path="/app/messages/compose" element={<NewConversationCompose />} />
        <Route path="/app/messages/:id" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

const box = () => screen.getByPlaceholderText('Send a message...');
const where = () => screen.getByTestId('where');
const go = (name: string) => userEvent.click(screen.getByRole('link', { name }));
const answered = (conversation_id: string): { conversation_id: string; message: ApiMessage } => ({
  conversation_id, message: { id: 'm1', sender_id: 'me', body: 'Hi Sam', created_at: '2026-10-11T12:00:00Z' },
});

beforeEach(() => {
  sendMessage.mockReset();
  inbox.refetch.mockReset().mockResolvedValue(undefined);
  inbox.drafts.clear();
});

describe('NewConversationCompose', () => {
  it('sends the first message to the person, and opens the conversation once the inbox has it', async () => {
    sendMessage.mockResolvedValueOnce(answered('c9'));
    const inboxRead = deferred();
    inbox.refetch.mockReturnValueOnce(inboxRead.promise);
    renderAt(SAM);
    expect(screen.getByRole('heading', { name: 'Sam Lee' })).toBeInTheDocument();
    await userEvent.type(box(), 'Hi Sam{Enter}');
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ toUserId: 'u2', body: 'Hi Sam' });
    await waitFor(() => expect(inbox.refetch).toHaveBeenCalledTimes(1));
    expect(where()).toHaveTextContent(SAM);
    await act(async () => inboxRead.resolve());
    expect(where()).toHaveTextContent(/^\/app\/messages\/c9$/);
  });

  it('says so when the address names nobody', () => {
    renderAt('/app/messages/compose?name=Sam%20Lee');
    expect(screen.getByText('Missing recipient. Go back to the project page and click Message again.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('keeps what is typed for each person in their own box', async () => {
    renderAt(SAM);
    await userEvent.type(box(), 'for Sam');
    await go('Write to Bo');
    expect(screen.getByRole('heading', { name: 'Bo Park' })).toBeInTheDocument();
    expect(box()).toHaveValue('');
    await userEvent.type(box(), 'for Bo');
    await go('Write to Sam');
    expect(box()).toHaveValue('for Sam');
    await go('Write to Bo');
    expect(box()).toHaveValue('for Bo');
  });

  it('stays with the person now being written to when an earlier message is answered', async () => {
    const answer = deferred<ReturnType<typeof answered>>();
    sendMessage.mockReturnValueOnce(answer.promise);
    renderAt(SAM);
    await userEvent.type(box(), 'Hi Sam{Enter}');
    await go('Write to Bo');
    await userEvent.type(box(), 'Hi Bo');
    await act(async () => answer.resolve(answered('c9')));
    expect(inbox.refetch).toHaveBeenCalledTimes(1);
    expect(where()).toHaveTextContent(BO);
    expect(box()).toHaveValue('Hi Bo');
  });

  it('gives a message that failed back to the person it was for', async () => {
    const answer = deferred<never>();
    sendMessage.mockReturnValueOnce(answer.promise);
    renderAt(SAM);
    await userEvent.type(box(), 'Hi Sam{Enter}');
    await go('Write to Bo');
    await act(async () => answer.reject(new Error('Cannot message this user')));
    expect(box()).toHaveValue('');
    expect(screen.queryByText('Cannot message this user')).toBeNull();
    await go('Write to Sam');
    expect(box()).toHaveValue('Hi Sam');
  });
});
