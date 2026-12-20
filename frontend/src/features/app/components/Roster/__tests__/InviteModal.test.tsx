/**
 * The invite composer: the body's token markup (which backend/app/emails/sanitize.py reads), the
 * plain text sent beside it, re-inserting a deleted token, and the per-class draft.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InviteModal, { type InvitePayload } from '../InviteModal';

const CODE = 'ABC123';
const CLASS_NAME = 'CSE 115C';
const DRAFT_KEY = `invite_draft_${CODE}`;
const signupUrl = () => `${window.location.origin}/studentsignup`;
const defaultBody = () =>
  `Your instructor has invited you to join ${CLASS_NAME} on GrepThink.\n\n` +
  `1. Create your student account: ${signupUrl()}\n` +
  `2. After signing up, join the class with access code: ${CODE}`;

function renderModal(isOpen = true) {
  const onSend = vi.fn<(payload: InvitePayload) => void>();
  const onClose = vi.fn();
  const props = {
    onClose,
    onSend,
    initialEmails: ['ada@ucsc.edu'],
    className: CLASS_NAME,
    courseCode: CODE,
    isSending: false,
  };
  const view = render(<InviteModal {...props} isOpen={isOpen} />);
  const setOpen = (open: boolean) => view.rerender(<InviteModal {...props} isOpen={open} />);
  return { onSend, onClose, setOpen };
}

const editor = () => document.querySelector<HTMLDivElement>('[contenteditable="true"]')!;
const sendButton = () => screen.getByRole('button', { name: /^Send \d+ invitation/ });

describe('InviteModal', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('writes the sign-up link and access code as the token spans the backend reads', () => {
    renderModal();

    const signup = editor().querySelector<HTMLElement>('span[data-token="SIGNUP_LINK"]');
    const code = editor().querySelector<HTMLElement>('span[data-token="ACCESS_CODE"]');
    expect(signup).not.toBeNull();
    expect(signup!.dataset.value).toBe(signupUrl());
    expect(signup!.getAttribute('contenteditable')).toBe('false');
    expect(code!.dataset.value).toBe(CODE);
  });

  it('turns the editor back into the same plain text, and sends it with the HTML', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();

    // An input event makes the modal read the body back out of the editor's DOM.
    fireEvent.input(editor());
    await user.click(sendButton());

    expect(onSend).toHaveBeenCalledTimes(1);
    const payload = onSend.mock.calls[0][0];
    expect(payload.body).toBe(defaultBody());
    expect(payload.emails).toEqual(['ada@ucsc.edu']);
    expect(payload.bodyHtml).toContain(`data-token="SIGNUP_LINK" data-value="${signupUrl()}"`);
    expect(payload.bodyHtml).toContain(`data-token="ACCESS_CODE" data-value="${CODE}"`);
  });

  it('offers to re-insert a token deleted from the body, and puts it back', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    expect(screen.queryByRole('button', { name: /Signup link/ })).not.toBeInTheDocument();

    editor().querySelector('span[data-token="SIGNUP_LINK"]')!.remove();
    fireEvent.input(editor());
    expect(screen.queryByRole('button', { name: /Access code/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Signup link/ }));

    expect(screen.queryByRole('button', { name: /Signup link/ })).not.toBeInTheDocument();
    const restored = editor().querySelector<HTMLElement>('span[data-token="SIGNUP_LINK"]');
    expect(restored!.dataset.value).toBe(signupUrl());

    await user.click(sendButton());
    const payload = onSend.mock.calls[0][0];
    expect(payload.body).toContain(signupUrl());
    expect(payload.bodyHtml).toContain('data-token="SIGNUP_LINK"');
  });

  it('saves an edited message as a draft on close, and restores it on the next open', async () => {
    const user = userEvent.setup();
    const { onClose, setOpen } = renderModal();
    const subject = screen.getByRole('textbox', { name: 'Subject' });
    await user.clear(subject);
    await user.type(subject, 'Week 1: join us');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)!)).toMatchObject({
      recipients: ['ada@ucsc.edu'],
      subject: 'Week 1: join us',
    });

    setOpen(false);
    setOpen(true);
    // Every opening starts from the default message, with the draft offered beside it.
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue(`Join ${CLASS_NAME} on GrepThink`);
    expect(screen.getByText('You have a saved draft for this class.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Restore draft' }));
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue('Week 1: join us');
    expect(screen.queryByText('You have a saved draft for this class.')).not.toBeInTheDocument();
  });

  it('saves no draft when the message was left as it opened', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('drops the draft once the invitations are sent', async () => {
    const user = userEvent.setup();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ recipients: [], cc: [], bcc: [], subject: 'Old', body: 'Old' }));
    renderModal();
    expect(screen.getByText('You have a saved draft for this class.')).toBeInTheDocument();

    await user.click(sendButton());
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });
});
