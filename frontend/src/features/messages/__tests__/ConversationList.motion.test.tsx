import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiConversationSummary } from '@/lib/api';
import { stubMotion } from '@/test/motion';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('../components/ConversationMenu', () => ({ ConversationMenu: () => null }));
vi.mock('../components/NewConversationSearch', () => ({ NewConversationSearch: () => <button type="button">New conversation</button> }));
const inbox = vi.hoisted(() => ({ error: null as string | null, refetch: () => Promise.resolve(), loadCount: 1 }));
vi.mock('../hooks/useConversations', () => ({ useConversations: () => inbox }));

import { ConversationList } from '../components/ConversationList';

const dm = (id: string, name: string, unread_count = 0): ApiConversationSummary => ({
  id, type: 'dm', project_id: null, team_name: null, participants: [],
  other_user: { id: `u-${id}`, email: `${id}@ucsc.edu`, name }, last_message: null, unread_count,
  other_user_last_read_at: null, can_send: true, last_message_at: null,
});
const sam = dm('c1', 'Sam Lee');
const bo = dm('c2', 'Bo Park');
const kim = dm('c3', 'Kim Cho');

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  inbox.loadCount = 1;
  motion = stubMotion();
});
afterEach(() => {
  vi.restoreAllMocks();
  motion.restore();
});

const list = (conversations: ApiConversationSummary[], loading = false) =>
  <ConversationList conversations={conversations} loading={loading} />;
const row = (name: string) => screen.getByText(name).closest('.messages-list__item') as HTMLElement;
const moved = () => motion.played.map(({ el }) => el.querySelector('.messages-list__name')?.textContent);
const folding = (name: string) => screen.getByText(name).closest('li')!.hasAttribute('data-folding');

/** Each row 70px tall, one under the other, as jsdom lays nothing out. */
function layOutRows() {
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const at = Array.from(document.querySelectorAll('.messages-list__item')).indexOf(this);
    return new DOMRect(0, Math.max(at, 0) * 70, 320, 70);
  });
}

describe('the inbox arrives', () => {
  it('in turn after its skeleton, once', () => {
    const { rerender } = render(list([], true));
    expect(motion.played).toEqual([]);
    rerender(list([sam, bo]));
    expect(moved()).toEqual(['Sam Lee', 'Bo Park']);
    rerender(list([{ ...sam }, { ...bo }]));
    expect(motion.played).toHaveLength(2);
  });

  it('not at all when it was loaded before the page', () => {
    render(list([sam, bo]));
    expect(motion.played).toEqual([]);
  });
});

describe('a conversation comes, goes and moves', () => {
  it('folds a new one in at the top', async () => {
    const { rerender } = render(list([sam, bo]));
    rerender(list([kim, sam, bo]));
    expect(folding('Kim Cho')).toBe(true);
    expect(folding('Sam Lee')).toBe(false);
    await motion.finish();
    expect(folding('Kim Cho')).toBe(false);
  });

  it('puts one that came while the connection was down there at once', () => {
    layOutRows();
    const { rerender } = render(list([sam, bo]));
    inbox.loadCount = 2;
    rerender(list([kim, bo, sam]));
    expect(folding('Kim Cho')).toBe(false);
    expect(motion.played).toEqual([]);
  });

  it('folds a deleted one away, inert, and then says the inbox is empty', async () => {
    const { rerender } = render(list([sam]));
    rerender(list([]));
    expect(row('Sam Lee').closest('[inert]')).not.toBeNull();
    expect(screen.queryByText(/No conversations yet/)).toBeNull();
    await motion.finish();
    expect(screen.queryByText('Sam Lee')).toBeNull();
    expect(screen.getByText(/No conversations yet/)).toBeInTheDocument();
  });

  it('glides one with a new message to the top, and the ones above it down, with no ring', () => {
    layOutRows();
    const { rerender } = render(list([sam, bo, kim]));
    const kept = row('Kim Cho');
    rerender(list([{ ...kim, unread_count: 1 }, sam, bo]));
    expect(row('Kim Cho')).toBe(kept);
    expect(motion.played.map(({ el, frames }) => [el.getAttribute('data-reorder-id'), frames[0].translate])).toEqual([
      ['c3', '0px 140px'], ['c1', '0px -70px'], ['c2', '0px -70px'],
    ]);
    expect(motion.played[0].timing).toMatchObject({ duration: 320, easing: 'cubic-bezier(.4, 0, .2, 1)' });
    expect(document.querySelector('.gt-moved')).toBeNull();
  });
});

describe('the unread count', () => {
  it('fades out while the row is read at once', async () => {
    const { rerender } = render(list([dm('c1', 'Sam Lee', 3)]));
    expect(row('Sam Lee')).toHaveClass('messages-list__item--unread');
    rerender(list([sam]));
    expect(row('Sam Lee')).not.toHaveClass('messages-list__item--unread');
    const count = within(row('Sam Lee')).getByText('3 unread').parentElement!;
    expect(count).toHaveAttribute('inert');
    await motion.finish();
    expect(count).not.toBeInTheDocument();
  });
});

it('counts nothing on the conversation that is open: a message there is read as it comes', () => {
  render(<ConversationList conversations={[dm('c1', 'Sam Lee', 1), dm('c2', 'Bo Park', 1)]} loading={false} activeId="c1" />);
  expect(within(row('Sam Lee')).queryByText('1 unread')).toBeNull();
  expect(within(row('Bo Park')).getByText('1 unread')).toBeInTheDocument();
});

describe('the search in the header', () => {
  it('fades over the title and the pencil with focus in it at once, and swaps the rows with no move', async () => {
    layOutRows();
    render(list([sam, bo]));
    await userEvent.click(screen.getByRole('button', { name: 'Search conversations' }));
    const field = screen.getByRole('searchbox', { name: 'Search conversations' });
    expect(field).toHaveFocus();
    expect(screen.getByText('All Messages')).toHaveAttribute('inert');
    expect(screen.getByText('New conversation').closest('[inert]')).not.toBeNull();
    await motion.finish();
    expect(screen.queryByText('All Messages')).toBeNull();
    expect(screen.queryByText('New conversation')).toBeNull();

    await userEvent.type(field, 'bo');
    expect(screen.queryByText('Sam Lee')).toBeNull();
    await userEvent.keyboard('{Escape}');
    // It keeps what was typed as it leaves.
    expect(field).toHaveValue('bo');
    expect(field.closest('[inert]')).not.toBeNull();
    expect(screen.getByText('Sam Lee').closest('[inert]')).toBeNull();
    expect(motion.played).toEqual([]);
    await motion.finish();
    expect(field).not.toBeInTheDocument();

    // Opened again as it leaves, it takes focus again, empty.
    await userEvent.click(screen.getByRole('button', { name: 'Search conversations' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close search' }));
    await userEvent.click(screen.getByRole('button', { name: 'Search conversations' }));
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });
});
