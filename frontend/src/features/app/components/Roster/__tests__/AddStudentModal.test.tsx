/** The Add Student window: what it refuses to send, what it sends, and when it closes. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import AddStudentModal from '../AddStudentModal';

function renderModal(isSubmitting = false) {
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  const modal = (isOpen: boolean) => (
    <AddStudentModal isOpen={isOpen} onClose={onClose} onSubmit={onSubmit} isSubmitting={isSubmitting} />
  );
  const view = render(modal(true));
  return { onSubmit, onClose, setOpen: (open: boolean) => view.rerender(modal(open)) };
}

const box = (name: string) => screen.getByRole('textbox', { name });
const add = () => screen.getByRole('button', { name: 'Add Student' });

async function fill(user: ReturnType<typeof userEvent.setup>, first: string, last: string, email: string) {
  await user.type(box('First Name'), first);
  await user.type(box('Last Name'), last);
  await user.type(box('Email'), email);
}

describe('AddStudentModal', () => {
  it.each([
    ['no first name', ' ', 'Doe', 'jane@ucsc.edu'],
    ['no last name', 'Jane', ' ', 'jane@ucsc.edu'],
    ['an email the browser lets through', 'Jane', 'Doe', 'jane@ucsc'],
  ])('sends nothing with %s', async (_case, first, last, email) => {
    const user = userEvent.setup();
    const { onSubmit } = renderModal();
    await fill(user, first, last, email);
    await user.click(add());

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('sends the names and the email without the spaces around them', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderModal();
    await fill(user, ' Jane ', ' van Doe ', 'jane@ucsc.edu');
    await user.click(add());

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      firstName: 'Jane',
      lastName: 'van Doe',
      email: 'jane@ucsc.edu',
    });
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();
    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open while the student is being added', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal(true);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('is empty when it opens again', async () => {
    const user = userEvent.setup();
    const { setOpen } = renderModal();
    await fill(user, 'Jane', 'Doe', 'jane@ucsc.edu');
    setOpen(false);
    setOpen(true);

    expect(['First Name', 'Last Name', 'Email'].map((name) => (box(name) as HTMLInputElement).value)).toEqual(['', '', '']);
  });
});
