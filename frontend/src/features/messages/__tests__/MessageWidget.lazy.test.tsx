import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MessageWidget } from '../components/MessageWidget';

// Counts loads of a module only the open panel needs: the inbox list, which brings the Markdown
// renderer with it. The tab alone must not load it, so the shell's first download leaves it out.
const loads = vi.hoisted(() => ({ list: 0 }));
vi.mock('../components/ConversationList', async (importOriginal) => {
  loads.list += 1;
  return importOriginal();
});
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
const inbox = vi.hoisted(() => ({ conversations: [], loading: false, error: null, refetch: () => Promise.resolve() }));
vi.mock('../hooks/useConversations', () => ({ useConversations: () => inbox }));
vi.mock('../hooks/useUnreadTotal', () => ({ useUnreadTotal: () => 2 }));
vi.mock('../components/ConversationMenu', () => ({ ConversationMenu: () => null }));
vi.mock('../components/NewConversationSearch', () => ({ NewConversationSearch: () => null }));

describe('MessageWidget loading', () => {
  it('draws the tab without the panel’s code, starts loading it on hover, and opens it on click', async () => {
    render(<MemoryRouter initialEntries={['/app']}><MessageWidget /></MemoryRouter>);
    const tab = screen.getByRole('button', { name: 'Open messages, 2 unread' });
    expect(tab).toHaveTextContent('2');
    expect(loads.list).toBe(0);

    await userEvent.hover(tab);
    await waitFor(() => expect(loads.list).toBe(1));

    await userEvent.click(tab);
    const dialog = await screen.findByRole('dialog', { name: 'Messages' });
    expect(dialog).toHaveTextContent(/No conversations yet/);
    expect(dialog).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Open messages, 2 unread' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Minimize' }));
    expect(screen.getByRole('button', { name: 'Open messages, 2 unread' })).toHaveFocus();
    expect(loads.list).toBe(1);
  });
});
