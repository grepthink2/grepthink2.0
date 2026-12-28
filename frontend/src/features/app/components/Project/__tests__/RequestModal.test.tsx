import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';

const requestJoinProject = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ api: { requestJoinProject } }));

import RequestModal from '../RequestModal';

const field = () => screen.getByRole('textbox', { name: 'Add a message (optional)' });
const send = () => screen.getByRole('button', { name: 'Send request' });

function setUp() {
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  const modal = (isOpen: boolean) => (
    <RequestModal isOpen={isOpen} projectId="p1" onClose={onClose} onSuccess={onSuccess} />
  );
  const { rerender } = render(modal(true));
  return { onClose, onSuccess, user: userEvent.setup(), show: (isOpen: boolean) => rerender(modal(isOpen)) };
}

describe('RequestModal', () => {
  beforeEach(() => {
    requestJoinProject.mockReset();
  });

  it('sends the message, then closes with the request it made', async () => {
    requestJoinProject.mockResolvedValue({ id: 'r1' });
    const { user, onClose, onSuccess } = setUp();
    expect(screen.getByRole('dialog', { name: 'Project Request' })).toBeInTheDocument();
    await user.type(field(), 'Hello');
    await user.click(send());

    expect(requestJoinProject).toHaveBeenCalledWith('p1', 'Hello');
    expect(onSuccess).toHaveBeenCalledWith('r1');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open while it sends, and says why when it is refused', async () => {
    let refuse: (error: Error) => void = () => {};
    requestJoinProject.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    const { user, onClose } = setUp();
    await user.type(field(), 'Hello');
    await user.click(send());
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => refuse(new Error('This team is full')));
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('This team is full');
    expect(field()).toHaveValue('Hello');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps a message that is too long, and does not send it', async () => {
    const { user } = setUp();
    const long = 'a'.repeat(501);
    fireEvent.change(field(), { target: { value: long } });
    await user.click(send());
    expect(requestJoinProject).not.toHaveBeenCalled();
    expect(field()).toHaveValue(long);
    expect(field()).toBeInvalid();
    expect(field()).toHaveFocus();
  });

  describe('with motion', () => {
    let motion: ReturnType<typeof stubMotion>;
    beforeEach(() => {
      motion = stubMotion();
    });
    afterEach(() => motion.restore());

    it('leaves with its words still in it, and opens empty the next time', async () => {
      requestJoinProject.mockRejectedValue(new Error('This team is full'));
      const { user, show } = setUp();
      await user.type(field(), 'Hello');
      await user.click(send());
      await screen.findByText('This team is full');

      show(false);
      const leaving = document.querySelector('[inert]') as HTMLElement;
      expect(within(leaving).getByDisplayValue('Hello')).toBeInTheDocument();
      expect(within(leaving).getByText('This team is full')).toBeInTheDocument();
      await motion.finish();
      expect(document.querySelector('.gt-modal')).toBeNull();

      show(true);
      expect(field()).toHaveValue('');
      expect(screen.queryByText('This team is full')).not.toBeInTheDocument();
    });
  });
});
