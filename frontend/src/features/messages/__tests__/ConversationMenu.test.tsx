import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';
import { ConversationMenu } from '../components/ConversationMenu';

const mocks = vi.hoisted(() => ({
  deleteConversation: vi.fn(),
  markConversationRead: vi.fn(),
  refetch: vi.fn(),
  optimisticMarkRead: vi.fn(),
  dropConversation: vi.fn(),
}));
vi.mock('@/lib/api', () => ({
  api: { deleteConversation: mocks.deleteConversation, markConversationRead: mocks.markConversationRead },
}));
vi.mock('../hooks/useConversations', () => ({
  useConversations: () => ({
    refetch: mocks.refetch, optimisticMarkRead: mocks.optimisticMarkRead, dropConversation: mocks.dropConversation,
  }),
}));

const trigger = () => screen.getByRole('button', { name: 'Conversation actions' });

/** The menu as the inbox mounts it: inside a row that opens its conversation on a click, Enter or Space. */
function renderInRow(props: Partial<ComponentProps<typeof ConversationMenu>> = {}) {
  const onRowClick = vi.fn();
  const onRowKeyDown = vi.fn();
  const onDeleted = vi.fn();
  const { unmount } = render(
    <div onClick={onRowClick} onKeyDown={onRowKeyDown}>
      <ConversationMenu conversationId="c1" onDeleted={onDeleted} {...props} />
    </div>,
  );
  return { onRowClick, onRowKeyDown, onDeleted, unmount };
}

async function openDeleteDialog() {
  await userEvent.click(trigger());
  await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  // The dialog's code loads the first time it opens.
  return screen.findByRole('alertdialog', { name: 'Delete this conversation?' });
}

describe('ConversationMenu', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;
  let alertSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mocks.deleteConversation.mockReset().mockResolvedValue(undefined);
    mocks.markConversationRead.mockReset().mockResolvedValue(undefined);
    mocks.refetch.mockReset().mockResolvedValue(undefined);
    mocks.optimisticMarkRead.mockReset();
    mocks.dropConversation.mockReset();
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens the kit menu on the first row, moves with the arrow keys and closes on Esc back to the trigger', async () => {
    renderInRow();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger());

    expect(screen.getByRole('menu', { name: 'Conversation actions' })).toBeInTheDocument();
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Mark as read' })).toHaveFocus());
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('asks in a ConfirmDialog before deleting, then deletes, refreshes the inbox and reports it', async () => {
    const { onDeleted } = renderInRow();
    const dialog = await openDeleteDialog();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mocks.deleteConversation).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(mocks.deleteConversation).toHaveBeenCalledWith('c1');
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(mocks.dropConversation).toHaveBeenCalledExactlyOnceWith('c1');
  });

  describe('with motion', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => {
      motion.restore();
    });

    it('lets the menu leave, inert, with focus back on its button', async () => {
      renderInRow();
      await userEvent.click(trigger());
      const menu = screen.getByRole('menu');
      await userEvent.keyboard('{Escape}');
      expect(menu.closest('[inert]')).not.toBeNull();
      expect(trigger()).toHaveFocus();
      await motion.finish();
      expect(menu).not.toBeInTheDocument();
    });

    it('takes the conversation away only once the dialog has left', async () => {
      const { onDeleted } = renderInRow();
      const dialog = await openDeleteDialog();
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(dialog).toHaveAttribute('inert'));
      expect(mocks.deleteConversation).toHaveBeenCalledWith('c1');
      expect(mocks.dropConversation).not.toHaveBeenCalled();
      expect(onDeleted).not.toHaveBeenCalled();
      await motion.finish();
      expect(dialog).not.toBeInTheDocument();
      expect(mocks.dropConversation).toHaveBeenCalledExactlyOnceWith('c1');
      expect(onDeleted).toHaveBeenCalledTimes(1);
      expect(mocks.refetch).toHaveBeenCalledTimes(1);
    });

    it('takes out the one deleted, and leaves the page alone, when the header has moved on to another', async () => {
      const onDeleted = vi.fn();
      const { rerender } = render(<ConversationMenu conversationId="c1" onDeleted={onDeleted} />);
      const dialog = await openDeleteDialog();
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(dialog).toHaveAttribute('inert'));
      rerender(<ConversationMenu conversationId="c2" onDeleted={onDeleted} />);
      await motion.finish();
      expect(mocks.dropConversation).toHaveBeenCalledExactlyOnceWith('c1');
      expect(onDeleted).not.toHaveBeenCalled();
    });

    it.each([
      ['as the dialog leaves', false],
      ['before the server answers', true],
    ])('takes it out of the inbox, and nobody anywhere, when its page is closed %s', async (_when, early) => {
      const answer = deferred<void>();
      mocks.deleteConversation.mockReturnValue(answer.promise);
      const { onDeleted, unmount } = renderInRow();
      const dialog = await openDeleteDialog();
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
      if (early) unmount();
      await act(async () => answer.resolve());
      if (!early) {
        expect(dialog).toHaveAttribute('inert');
        unmount();
      }
      expect(mocks.dropConversation).toHaveBeenCalledExactlyOnceWith('c1');
      expect(mocks.refetch).toHaveBeenCalledTimes(1);
      expect(onDeleted).not.toHaveBeenCalled();
    });
  });

  it('keeps the dialog open with the error in it when the delete fails, with no browser alert or console call', async () => {
    mocks.deleteConversation.mockRejectedValue(new Error('500'));
    const { onDeleted } = renderInRow();
    const dialog = await openDeleteDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Could not delete the conversation. Try again.')).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(mocks.refetch).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('cancels without deleting and gives focus back to the trigger', async () => {
    renderInRow();
    const dialog = await openDeleteDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(mocks.deleteConversation).not.toHaveBeenCalled();
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it('never opens the row it sits in: clicks, Enter and Space stop at the menu and its dialog', async () => {
    const { onRowClick, onRowKeyDown } = renderInRow();
    await userEvent.click(trigger());
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Mark as read' })).toHaveFocus());
    await userEvent.keyboard('{ArrowDown}{Enter}');
    const dialog = await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
    await userEvent.keyboard(' ');

    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(mocks.deleteConversation).not.toHaveBeenCalled();
    expect(onRowClick).not.toHaveBeenCalled();
    expect(onRowKeyDown).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Enter' }));
    expect(onRowKeyDown).not.toHaveBeenCalledWith(expect.objectContaining({ key: ' ' }));
  });

  it('marks the conversation read at once, closes the menu and refreshes the inbox', async () => {
    renderInRow({ unread_count: 2 });
    await userEvent.click(trigger());
    const markRead = screen.getByRole('menuitem', { name: 'Mark as read' });
    expect(markRead).toHaveClass('conversation-menu__item--unread');

    await userEvent.click(markRead);

    expect(mocks.optimisticMarkRead).toHaveBeenCalledWith('c1');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(mocks.markConversationRead).toHaveBeenCalledWith('c1');
    await waitFor(() => expect(mocks.refetch).toHaveBeenCalledTimes(1));
  });

  it('refreshes the inbox after a failed mark as read, so the row shows the server’s unread count again', async () => {
    mocks.markConversationRead.mockRejectedValue(new Error('500'));
    renderInRow();
    await userEvent.click(trigger());
    expect(screen.getByRole('menuitem', { name: 'Mark as read' })).not.toHaveClass('conversation-menu__item--unread');

    await userEvent.click(screen.getByRole('menuitem', { name: 'Mark as read' }));

    await waitFor(() => expect(mocks.refetch).toHaveBeenCalledTimes(1));
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
