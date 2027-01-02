import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { stubMotion } from '@/test/motion';
import { Where } from '@/test/Where';
import { onTouchScreen } from '@/test/touch';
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

  it.each([['the search', false], ['the panel on a touch screen, where the keyboard would cover the people', true]])('opens on %s, and gives focus back', async (_, touch) => {
    if (touch) onTouchScreen();
    vi.mocked(api.getContacts).mockResolvedValue({ contacts: [] });
    render(<MemoryRouter><NewConversationSearch /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(touch ? screen.getByRole('dialog', { name: 'New conversation' }) : screen.getByPlaceholderText('Search classmates…')).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'New conversation' })).toHaveFocus();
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

  it('opens a message to the only person found on Enter, never to one from the search before', async () => {
    const sam = { id: 'u2', name: 'Sam Lee', email: 'sam@ucsc.edu' };
    const bo = { id: 'u3', name: 'Bo Park', email: 'bo@ucsc.edu' };
    vi.mocked(api.getContacts).mockImplementation(async (q) => ({
      contacts: [sam, bo].filter((c) => c.name.toLowerCase().includes(q ?? '')),
    }));
    render(<MemoryRouter initialEntries={['/app/messages']}><NewConversationSearch /><Where /></MemoryRouter>);
    const where = screen.getByTestId('where');
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    const search = screen.getByPlaceholderText('Search classmates…');
    await screen.findByRole('button', { name: 'Bo Park' });
    await userEvent.type(search, '{Enter}');
    expect(where).toHaveTextContent(/^\/app\/messages$/);

    await userEvent.type(search, 'sam');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Bo Park' })).toBeNull());
    await screen.findByRole('button', { name: 'Sam Lee' });
    // All at once, so the search for "bo" has not been answered when Enter is pressed.
    fireEvent.change(search, { target: { value: 'bo' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(where).toHaveTextContent(/^\/app\/messages$/);
    await screen.findByRole('button', { name: 'Bo Park' });
    await userEvent.type(search, '{Enter}');
    expect(where).toHaveTextContent('/app/messages/compose?to=u3&name=Bo%20Park');
  });

  it.each([
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ['a click outside', () => userEvent.click(screen.getByText('Elsewhere'))],
  ])('closes on %s, and opens again on everyone with an empty box', async (_how, close) => {
    const sam = { id: 'u2', name: 'Sam Lee', email: 'sam@ucsc.edu' };
    const bo = { id: 'u3', name: 'Bo Park', email: 'bo@ucsc.edu' };
    vi.mocked(api.getContacts).mockImplementation(async (q) => ({ contacts: q ? [sam] : [sam, bo] }));
    render(<MemoryRouter><NewConversationSearch /><p>Elsewhere</p></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    await screen.findByRole('button', { name: 'Bo Park' });
    await userEvent.type(screen.getByPlaceholderText('Search classmates…'), 'sam');
    // A click inside is not one outside.
    await userEvent.click(screen.getByPlaceholderText('Search classmates…'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Bo Park' })).toBeNull());
    await screen.findByRole('button', { name: 'Sam Lee' });
    await close();
    expect(screen.queryByPlaceholderText('Search classmates…')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(screen.getByPlaceholderText('Search classmates…')).toHaveValue('');
    expect(await screen.findByRole('button', { name: 'Bo Park' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sam Lee' })).toBeInTheDocument();
  });

  it('takes focus at once, plays its people once an opening, and leaves with the search still in it', async () => {
    const sam = { id: 'u2', name: 'Sam Lee', email: 'sam@ucsc.edu' };
    const bo = { id: 'u3', name: 'Bo Park', email: 'bo@ucsc.edu' };
    vi.mocked(api.getContacts).mockImplementation(async (q) => ({ contacts: q ? [sam] : [sam, bo] }));
    const motion = stubMotion();
    try {
      render(<MemoryRouter><NewConversationSearch /></MemoryRouter>);
      const trigger = screen.getByRole('button', { name: 'New conversation' });
      await userEvent.click(trigger);
      const search = screen.getByPlaceholderText('Search classmates…');
      expect(search).toHaveFocus();
      expect(motion.played).toEqual([]);
      await screen.findByRole('button', { name: 'Bo Park' });
      expect(motion.played.map(({ el }) => el.textContent)).toEqual(['SLSam Lee', 'BPBo Park']);
      await userEvent.type(search, 'sam');
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Bo Park' })).toBeNull());
      await screen.findByRole('button', { name: 'Sam Lee' });
      expect(motion.played).toHaveLength(2);

      await userEvent.keyboard('{Escape}');
      expect(trigger).toHaveFocus();
      expect(search.closest('[inert]')).not.toBeNull();
      expect(search).toHaveValue('sam');
      expect(screen.queryByText('Bo Park')).toBeNull();
      await motion.finish();
      expect(search).not.toBeInTheDocument();

      await userEvent.click(trigger);
      await screen.findByRole('button', { name: 'Bo Park' });
      expect(motion.played).toHaveLength(4);
    } finally {
      motion.restore();
    }
  });
});
