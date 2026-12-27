import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Where } from '@/test/Where';
import { NewConversationSearch } from '../components/NewConversationSearch';

vi.mock('@/lib/api', () => ({ api: { getContacts: vi.fn() } }));
const { api } = await import('@/lib/api');

beforeEach(() => {
  vi.mocked(api.getContacts).mockReset();
});

describe('NewConversationSearch', () => {
  it('draws each result’s avatar hidden beside the printed name, and "?" for a contact with no name or email', async () => {
    vi.mocked(api.getContacts).mockResolvedValue({
      contacts: [
        { id: 'u1', name: 'Sam Lee', email: 'sam@ucsc.edu', image_url: 'https://img.example/sam.png' },
        { id: 'u2', name: null, email: null },
      ],
    });
    render(<MemoryRouter><NewConversationSearch /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));

    // A shown avatar would add its name to the result's: "Sam Lee Sam Lee".
    const sam = await screen.findByRole('button', { name: 'Sam Lee' });
    const photo = sam.querySelector('.gt-avatar');
    expect(photo?.tagName).toBe('IMG');
    expect(photo).toHaveAttribute('aria-hidden', 'true');
    expect(photo).toHaveClass('gt-avatar--md');

    const nobody = screen.getByRole('button', { name: 'Unknown' });
    expect(nobody.querySelector('.gt-avatar')).toHaveTextContent(/^\?$/);
  });

  it('asks the server for what was typed, and writes to the person chosen', async () => {
    const sam = { id: 'u2', name: 'Sam Lee', email: 'sam@ucsc.edu' };
    const bo = { id: 'u3', name: 'Bo Park & Co', email: 'bo@ucsc.edu' };
    vi.mocked(api.getContacts).mockImplementation(async (q) => ({ contacts: q === 'par' ? [bo] : [sam, bo] }));
    render(<MemoryRouter><NewConversationSearch /><Where /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    await screen.findByRole('button', { name: 'Sam Lee' });
    await userEvent.type(screen.getByPlaceholderText('Search classmates…'), 'par');
    await userEvent.click(await screen.findByRole('button', { name: 'Bo Park & Co' }));
    // Once on opening and once when the typing stops, not once a letter.
    expect(vi.mocked(api.getContacts).mock.calls).toEqual([[''], ['par']]);
    expect(screen.getByTestId('where')).toHaveTextContent('/app/messages/compose?to=u3&name=Bo%20Park%20%26%20Co');
    expect(screen.queryByPlaceholderText('Search classmates…')).toBeNull();
  });

  it('offers nobody from the last search when a search fails', async () => {
    vi.mocked(api.getContacts).mockImplementation(async (q) => {
      if (q) throw new Error('Request failed with status 503');
      return { contacts: [{ id: 'u2', name: 'Sam Lee', email: 'sam@ucsc.edu' }] };
    });
    render(<MemoryRouter initialEntries={['/app/messages']}><NewConversationSearch /><Where /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    await screen.findByRole('button', { name: 'Sam Lee' });
    await userEvent.type(screen.getByPlaceholderText('Search classmates…'), 'bo');
    expect(await screen.findByText('Request failed with status 503')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sam Lee' })).toBeNull();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/app\/messages$/);
  });
});
