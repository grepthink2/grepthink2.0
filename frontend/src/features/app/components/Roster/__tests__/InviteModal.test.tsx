/**
 * The invite composer: the body's token markup (which backend/app/emails/sanitize.py reads), the
 * plain text sent beside it, re-inserting a deleted token, links, who it goes to, and the per-class
 * draft.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import InviteModal, { type InvitePayload } from '../InviteModal';

const CODE = 'ABC123';
const CLASS_NAME = 'CSE 115C';
const DRAFT_KEY = `invite_draft_${CODE}`;
const signupUrl = () => `${window.location.origin}/studentsignup`;
const defaultBody = () =>
  `Your instructor has invited you to join ${CLASS_NAME} on GrepThink.\n\n` +
  `1. Create your student account: ${signupUrl()}\n` +
  `2. After signing up, join the class with access code: ${CODE}`;

function renderModal({ isOpen = true, isSending = false, className = CLASS_NAME } = {}) {
  const onSend = vi.fn<(payload: InvitePayload) => void>();
  const onClose = vi.fn();
  const props = {
    onClose,
    onSend,
    initialEmails: ['ada@ucsc.edu'],
    className,
    courseCode: CODE,
    isSending,
  };
  const view = render(<InviteModal {...props} isOpen={isOpen} />);
  const setOpen = (open: boolean) => view.rerender(<InviteModal {...props} isOpen={open} />);
  return { onSend, onClose, setOpen };
}

const editor = () => document.querySelector<HTMLDivElement>('[contenteditable="true"]')!;

/** Replaces the message, as typing over it would. */
function writeMessage(html: string) {
  editor().innerHTML = html;
  fireEvent.input(editor());
}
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

  it("shows a class name's & and < as they are, and sends them escaped", async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal({ className: 'R&D <Lab>' });
    expect(editor()).toHaveTextContent('to join R&D <Lab> on GrepThink.');
    fireEvent.input(editor());
    await user.click(sendButton());

    expect(onSend.mock.calls[0][0].body).toContain('to join R&D <Lab> on GrepThink.');
    expect(onSend.mock.calls[0][0].bodyHtml).toContain('to join R&amp;D &lt;Lab&gt; on GrepThink.');
  });

  it('saves everything edited as a draft on close, and restores it on the next open', async () => {
    const user = userEvent.setup();
    const { onClose, onSend, setOpen } = renderModal();
    const subject = screen.getByRole('textbox', { name: 'Subject' });
    await user.clear(subject);
    await user.type(subject, 'Week 1: join us');
    await user.click(screen.getByRole('button', { name: 'CC' }));
    await user.click(screen.getByRole('button', { name: 'BCC' }));
    await user.type(screen.getByPlaceholderText('Add recipient email'), 'bo@ucsc.edu{Enter}');
    await user.type(screen.getByPlaceholderText('Add CC email'), 'cc@ucsc.edu{Enter}');
    await user.type(screen.getByPlaceholderText('Add BCC email'), 'bcc@ucsc.edu{Enter}');
    writeMessage('See you <b>Monday</b>');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    setOpen(false);
    setOpen(true);
    // Every opening starts from the default message, with the draft offered beside it.
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue(`Join ${CLASS_NAME} on GrepThink`);
    expect(screen.getByText('You have a saved draft for this class.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Restore draft' }));
    expect(screen.queryByText('You have a saved draft for this class.')).not.toBeInTheDocument();
    // Who else gets a copy is in view before it is sent.
    expect(screen.getByRole('button', { name: 'Remove cc@ucsc.edu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove bcc@ucsc.edu' })).toBeInTheDocument();
    await user.click(sendButton());
    expect(onSend).toHaveBeenCalledExactlyOnceWith({
      emails: ['ada@ucsc.edu', 'bo@ucsc.edu'],
      cc: ['cc@ucsc.edu'],
      bcc: ['bcc@ucsc.edu'],
      subject: 'Week 1: join us',
      body: 'See you Monday',
      bodyHtml: 'See you <b>Monday</b>',
    });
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

  it('forgets a draft that is discarded', async () => {
    const user = userEvent.setup();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ recipients: [], cc: [], bcc: [], subject: 'Old', body: 'Old' }));
    renderModal();

    await user.click(screen.getByRole('button', { name: 'Discard draft' }));
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(screen.queryByText('You have a saved draft for this class.')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue(`Join ${CLASS_NAME} on GrepThink`);
  });

  it('closes on Escape and on a click outside, but not while the invitations are being sent', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();
    fireEvent.mouseDown(screen.getByRole('heading', { name: 'Send Invitation Emails' }));
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!);
    expect(onClose).toHaveBeenCalledTimes(2);
    cleanup();

    const sending = renderModal({ isSending: true });
    await user.keyboard('{Escape}');
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(sending.onClose).not.toHaveBeenCalled();
  });

  it('takes the focus when it opens, and gives it back when it closes', async () => {
    render(<button type="button">Invite All</button>);
    const opener = screen.getByRole('button', { name: 'Invite All' });
    const { setOpen } = renderModal({ isOpen: false });
    opener.focus();
    setOpen(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus());

    setOpen(false);
    expect(opener).toHaveFocus();
  });

  it.each([
    [
      'a list as numbered and bulleted lines',
      '<p>Bring:</p><ol><li>Laptop</li><li>Badge</li></ol><ul><li>Water</li></ul>',
      'Bring:\n1. Laptop\n2. Badge\n• Water\n',
    ],
    // Chrome starts each new line in a div.
    ['lines typed with Enter one under the other', 'Hi all,<div>see you</div><div>on Monday</div>', 'Hi all,\nsee you\non Monday\n'],
  ])('writes %s in the plain text', async (_what, html, text) => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    writeMessage(html);
    await user.click(sendButton());

    expect(onSend.mock.calls[0][0].body).toBe(text);
    expect(onSend.mock.calls[0][0].bodyHtml).toBe(html);
  });

  it.each([
    ['Bold', 'bold'],
    ['Italic', 'italic'],
    ['Underline', 'underline'],
    ['Strikethrough', 'strikeThrough'],
    ['Bullet list', 'insertUnorderedList'],
    ['Numbered list', 'insertOrderedList'],
  ])('%s changes the message, and what is sent', async (name, command) => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    // jsdom has none. A browser's changes the words selected.
    const execCommand = vi.fn(() => { editor().innerHTML = '<i>Hi</i>'; return true; });
    Object.assign(document, { execCommand });
    await user.click(screen.getByRole('button', { name }));
    await user.click(sendButton());

    expect(execCommand).toHaveBeenCalledExactlyOnceWith(command, false, undefined);
    expect(onSend.mock.calls[0][0]).toMatchObject({ body: 'Hi', bodyHtml: '<i>Hi</i>' });
  });
});

describe('InviteModal — putting the link and the code back', () => {
  beforeEach(() => localStorage.clear());

  /** Opens the window on a draft that has neither. */
  async function restoreDraft(user: ReturnType<typeof userEvent.setup>) {
    const draft = { recipients: ['bo@ucsc.edu'], cc: [], bcc: [], subject: 'Old', body: 'See you Monday', bodyHtml: 'See you Monday' };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    const view = renderModal();
    // A browser puts the cursor at the start of an editor it focuses; jsdom moves nothing.
    editor().addEventListener('focus', () => {
      const selection = window.getSelection()!;
      if (!editor().contains(selection.anchorNode)) selection.setPosition(editor(), 0);
    });
    await user.click(screen.getByRole('button', { name: 'Restore draft' }));
    return view;
  }

  it('puts them at the end of a message nobody has clicked into, a space apart', async () => {
    const user = userEvent.setup();
    const { onSend } = await restoreDraft(user);
    await user.click(screen.getByRole('button', { name: 'Signup link' }));
    await user.click(screen.getByRole('button', { name: 'Access code' }));
    await user.click(sendButton());

    expect(onSend.mock.calls[0][0].body).toBe(`See you Monday ${signupUrl()} ${CODE} `);
  });

  it('puts one at the cursor, over the words selected', async () => {
    const user = userEvent.setup();
    const { onSend } = await restoreDraft(user);
    const words = editor().firstChild!;
    window.getSelection()!.setBaseAndExtent(words, 'See '.length, words, 'See you '.length);
    fireEvent.mouseUp(editor());
    await user.click(screen.getByRole('button', { name: 'Access code' }));
    await user.click(sendButton());

    expect(onSend.mock.calls[0][0].body).toBe(`See ${CODE} Monday`);
  });
});

describe('InviteModal — who it goes to', () => {
  beforeEach(() => localStorage.clear());

  it('cannot be sent without a recipient, or without a subject', async () => {
    const user = userEvent.setup();
    renderModal();
    const subject = screen.getByRole('textbox', { name: 'Subject' });
    await user.clear(subject);
    await user.type(subject, ' ');
    expect(sendButton()).toBeDisabled();
    await user.type(subject, 'Join us');
    expect(sendButton()).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Remove ada@ucsc.edu' }));
    expect(sendButton()).toBeDisabled();
  });

  it('adds a recipient in lower case, once, and refuses a bad address', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    const box = screen.getByPlaceholderText('Add recipient email');

    await user.type(box, 'Bo@UCSC.edu {Enter}');
    expect(screen.getByRole('button', { name: 'Remove bo@ucsc.edu' })).toBeInTheDocument();
    expect(box).toHaveValue('');

    await user.type(box, 'BO@ucsc.edu{Enter}');
    expect(screen.getByText('Already in the list')).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, 'cy@ucsc{Enter}');
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();

    await user.click(sendButton());
    expect(onSend.mock.calls[0][0].emails).toEqual(['ada@ucsc.edu', 'bo@ucsc.edu']);
  });

  it('keeps CC and BCC in lists of their own, and drops an address on a click', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    await user.click(screen.getByRole('button', { name: 'CC' }));
    await user.click(screen.getByRole('button', { name: 'BCC' }));
    await user.type(screen.getByPlaceholderText('Add recipient email'), 'bo@ucsc.edu{Enter}');
    await user.type(screen.getByPlaceholderText('Add CC email'), 'cc@ucsc.edu{Enter}');
    await user.type(screen.getByPlaceholderText('Add BCC email'), 'bcc@ucsc.edu{Enter}');
    await user.click(screen.getByRole('button', { name: 'Remove ada@ucsc.edu' }));
    await user.click(sendButton());

    const { emails, cc, bcc } = onSend.mock.calls[0][0];
    expect({ emails, cc, bcc }).toEqual({ emails: ['bo@ucsc.edu'], cc: ['cc@ucsc.edu'], bcc: ['bcc@ucsc.edu'] });
  });
});

describe('InviteModal — links in the message', () => {
  beforeEach(() => localStorage.clear());

  const textBox = () => screen.getByRole('textbox', { name: 'Text' });
  const urlBox = () => screen.getByRole('textbox', { name: 'URL' });

  /** Opens the link panel from the toolbar, which leaves the cursor in its first box. */
  async function openLinkPanel(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: /^Insert link/ }));
    await waitFor(() => expect(textBox()).toHaveFocus());
  }

  const apply = () => screen.getByRole('button', { name: 'Apply' });

  async function fillLink(user: ReturnType<typeof userEvent.setup>, text: string, url: string) {
    await waitFor(() => expect(textBox()).toHaveFocus());
    await user.clear(textBox());
    await user.type(textBox(), text);
    await user.clear(urlBox());
    await user.type(urlBox(), url);
    await user.click(apply());
  }

  it('puts a link at the end of a message nobody has clicked into', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    const before = editor().innerHTML;

    await openLinkPanel(user);
    await fillLink(user, 'Syllabus', 'https://canvas.ucsc.edu/115c');
    await user.click(sendButton());

    const { body, bodyHtml } = onSend.mock.calls[0][0];
    expect(bodyHtml).toBe(`${before} <a href="https://canvas.ucsc.edu/115c">Syllabus</a>`);
    // Apart from the access code the message ends with.
    expect(body).toBe(`${defaultBody()} Syllabus (https://canvas.ucsc.edu/115c)`);
  });

  it('still puts it at the end after the panel was closed once', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    // A browser puts the cursor at the start of an editor it focuses; jsdom moves nothing.
    editor().addEventListener('focus', () => window.getSelection()!.setPosition(editor(), 0));

    await openLinkPanel(user);
    await user.keyboard('{Escape}');
    await openLinkPanel(user);
    await fillLink(user, 'Syllabus', 'https://canvas.ucsc.edu/115c');
    await user.click(sendButton());

    expect(onSend.mock.calls[0][0].body).toBe(`${defaultBody()} Syllabus (https://canvas.ucsc.edu/115c)`);
  });

  it('adds a link on Enter in either box, and none without a text', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    await openLinkPanel(user);
    await user.click(apply());
    expect(screen.getByText('Add link')).toBeInTheDocument();
    await user.type(urlBox(), 'canvas.ucsc.edu');
    await user.type(textBox(), 'Syllabus{Enter}');
    expect(screen.queryByText('Add link')).not.toBeInTheDocument();

    await openLinkPanel(user);
    await user.type(textBox(), 'Zoom');
    await user.type(urlBox(), 'ucsc.zoom.us{Enter}');
    await user.click(sendButton());
    expect(onSend.mock.calls[0][0].body).toBe(
      `${defaultBody()} Syllabus (https://canvas.ucsc.edu) Zoom (https://ucsc.zoom.us)`,
    );
    expect(onSend.mock.calls[0][0].bodyHtml).toMatch(
      /<a href="https:\/\/canvas\.ucsc\.edu">Syllabus<\/a> <a href="https:\/\/ucsc\.zoom\.us">Zoom<\/a>$/,
    );
  });

  it.each([
    ['docs.example.edu/syllabus', 'https://docs.example.edu/syllabus', 'https://docs.example.edu/syllabus'],
    ['ta@ucsc.edu', 'mailto:ta@ucsc.edu', 'ta@ucsc.edu'],
  ])('completes an address typed as %s', async (typed, href, shown) => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    await openLinkPanel(user);
    await fillLink(user, 'Syllabus', typed);
    await user.click(sendButton());
    const { body, bodyHtml } = onSend.mock.calls[0][0];
    expect(bodyHtml).toMatch(new RegExp(` <a href="${href}">Syllabus</a>$`));
    expect(body).toBe(`${defaultBody()} Syllabus (${shown})`);
  });

  it('refuses an address that is no link, says so at its box, and takes it once it is one', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    const before = editor().innerHTML;
    await openLinkPanel(user);
    await fillLink(user, 'Syllabus', 'the syllabus');

    expect(editor().innerHTML).toBe(before);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a full link, like https://docs.example.edu/syllabus');
    expect(urlBox()).toHaveFocus();
    expect(urlBox()).toBeInvalid();
    expect(urlBox()).toHaveAccessibleDescription(/^Enter a full link/);

    await user.clear(urlBox());
    expect(screen.queryByText(/^Enter a full link/)).not.toBeInTheDocument();
    expect(urlBox()).toBeValid();
    await user.type(urlBox(), 'docs.example.edu{Enter}');
    await user.click(sendButton());
    expect(onSend.mock.calls[0][0].bodyHtml).toBe(`${before} <a href="https://docs.example.edu">Syllabus</a>`);
  });

  it('opens without the last address error', async () => {
    const user = userEvent.setup();
    renderModal();
    await openLinkPanel(user);
    await fillLink(user, 'Syllabus', 'https://');
    expect(screen.getByText(/^Enter a full link/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await openLinkPanel(user);
    expect(screen.queryByText(/^Enter a full link/)).not.toBeInTheDocument();
  });

  it('writes an address once in the plain text when it is the text of its link', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    writeMessage(
      '<a href="https://docs.example.edu/a">https://docs.example.edu/a</a>, '
      + '<a href="mailto:ta@ucsc.edu">ta@ucsc.edu</a>, <a href="https://docs.example.edu/b"><b>Course</b> plan</a>, '
      + '<a href="javascript:void(0)">nothing</a>',
    );
    await user.click(sendButton());
    expect(onSend.mock.calls[0][0].body).toBe(
      'https://docs.example.edu/a, ta@ucsc.edu, Course plan (https://docs.example.edu/b), nothing',
    );
  });

  it('opens the panel on the words selected with Ctrl+K, and closes it the same way', async () => {
    const user = userEvent.setup();
    renderModal();
    // The window takes the focus as it opens, which clears a selection made before that.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus());
    const words = editor().firstChild!;
    window.getSelection()!.setBaseAndExtent(words, 'Your '.length, words, 'Your instructor'.length);
    await user.keyboard('{Control>}k{/Control}');
    expect(textBox()).toHaveValue('instructor');

    await user.keyboard('{Control>}k{/Control}');
    expect(screen.queryByText('Add link')).not.toBeInTheDocument();
  });

  it('puts a space between two links added one after the other', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    await openLinkPanel(user);
    await fillLink(user, 'Syllabus', 'https://canvas.ucsc.edu/115c');
    await openLinkPanel(user);
    await fillLink(user, 'Zoom', 'https://ucsc.zoom.us/j/1');
    await user.click(sendButton());

    expect(onSend.mock.calls[0][0].body).toBe(
      `${defaultBody()} Syllabus (https://canvas.ucsc.edu/115c) Zoom (https://ucsc.zoom.us/j/1)`,
    );
  });

  it('puts a link at the end of a restored draft, wherever the cursor was before', async () => {
    const user = userEvent.setup();
    const draft = { recipients: ['bo@ucsc.edu'], cc: [], bcc: [], subject: 'Old', body: 'See you Monday', bodyHtml: 'See you Monday' };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    const { onSend } = renderModal();
    window.getSelection()!.setPosition(editor().firstChild!, 'Your '.length);
    fireEvent.mouseUp(editor());
    await user.click(screen.getByRole('button', { name: 'Restore draft' }));

    await openLinkPanel(user);
    await fillLink(user, 'Syllabus', 'https://canvas.ucsc.edu/115c');
    await user.click(sendButton());

    expect(onSend.mock.calls[0][0].body).toBe('See you Monday Syllabus (https://canvas.ucsc.edu/115c)');
  });

  it('puts a link over the words selected in the message', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    const words = editor().firstChild!;
    window.getSelection()!.setBaseAndExtent(words, 'Your '.length, words, 'Your instructor'.length);
    fireEvent.mouseUp(editor());

    await openLinkPanel(user);
    expect(textBox()).toHaveValue('instructor');
    await fillLink(user, 'professor', 'https://ucsc.edu/prof');
    await user.click(sendButton());

    const { body, bodyHtml } = onSend.mock.calls[0][0];
    expect(bodyHtml).toMatch(/^Your <a href="https:\/\/ucsc\.edu\/prof">professor<\/a> has invited you/);
    expect(body).toBe(defaultBody().replace('instructor', 'professor (https://ucsc.edu/prof)'));
  });

  it('changes a link that is clicked, and Remove leaves its text', async () => {
    const user = userEvent.setup();
    const { onSend } = renderModal();
    writeMessage('Read the <a href="https://old.example/a">Syllabus</a> first');

    await user.click(screen.getByRole('link', { name: 'Syllabus' }));
    expect(screen.getByText('Edit link')).toBeInTheDocument();
    expect(textBox()).toHaveValue('Syllabus');
    expect(urlBox()).toHaveValue('https://old.example/a');
    await fillLink(user, 'Course plan', 'https://new.example/b');
    await user.click(sendButton());
    expect(onSend.mock.calls[0][0]).toMatchObject({
      body: 'Read the Course plan (https://new.example/b) first',
      bodyHtml: 'Read the <a href="https://new.example/b">Course plan</a> first',
    });

    await user.click(screen.getByRole('link', { name: 'Course plan' }));
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.click(sendButton());
    expect(onSend.mock.calls[1][0]).toMatchObject({
      body: 'Read the Course plan first',
      bodyHtml: 'Read the Course plan first',
    });
  });

  it.each([
    ['the text box', textBox],
    ['the URL box', urlBox],
    ['the Apply button', apply],
  ])('closes only the panel on Escape in %s', async (_where, field) => {
    const user = userEvent.setup();
    const { onClose } = renderModal();
    await openLinkPanel(user);

    field().focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Add link')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // The next one is the window's.
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('InviteModal — what moves', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    localStorage.clear();
    motion = stubMotion();
  });
  afterEach(() => {
    motion.restore();
    localStorage.clear();
  });
  const draft = (rest = {}) => localStorage.setItem(DRAFT_KEY, JSON.stringify({
    recipients: ['bo@ucsc.edu'], cc: [], bcc: [], subject: 'Old', body: 'Old', ...rest,
  }));
  const leaving = (el: Element) => el.closest('[inert]') !== null;

  it('leaves with everything it held, and starts afresh when it opens again meanwhile', async () => {
    const user = userEvent.setup();
    const { setOpen } = renderModal();
    const dialog = screen.getByRole('dialog');
    await user.type(screen.getByRole('textbox', { name: 'Subject' }), '!');
    await user.type(screen.getByPlaceholderText('Add recipient email'), 'half');
    writeMessage('See you Monday');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    setOpen(false);

    expect(leaving(dialog)).toBe(true);
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue(`Join ${CLASS_NAME} on GrepThink!`);
    expect(editor()).toHaveTextContent('See you Monday');
    expect(screen.getByRole('button', { name: 'Remove ada@ucsc.edu' })).toBeInTheDocument();
    // The draft it saved is offered the next time, not on the way out.
    expect(screen.queryByText('You have a saved draft for this class.')).toBeNull();

    setOpen(true);
    expect(leaving(dialog)).toBe(false);
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveValue(`Join ${CLASS_NAME} on GrepThink`);
    expect(screen.getByPlaceholderText('Add recipient email')).toHaveValue('');
    expect(editor()).toHaveTextContent('Your instructor has invited you');
    expect(screen.getByText('You have a saved draft for this class.')).toBeInTheDocument();
  });

  it('folds the draft banner away', async () => {
    draft();
    const user = userEvent.setup();
    renderModal();
    await user.click(screen.getByRole('button', { name: 'Discard draft' }));
    const words = screen.getByText('You have a saved draft for this class.');
    expect(leaving(words)).toBe(true);
    await motion.finish();
    expect(words).not.toBeInTheDocument();
  });

  it('gives an opened CC or BCC field the focus at once, and folds it away again', async () => {
    const user = userEvent.setup();
    renderModal();
    for (const name of ['CC', 'BCC']) {
      const button = screen.getByRole('button', { name });
      await user.click(button);
      const field = screen.getByPlaceholderText(`Add ${name} email`);
      expect(field).toHaveFocus();
      expect(button).toHaveAttribute('aria-expanded', 'true');
      await user.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(leaving(field)).toBe(true);
      await motion.finish();
      expect(field).not.toBeInTheDocument();
    }
  });

  it('fades a chip in and out, and has those it opened with there at once', async () => {
    const user = userEvent.setup();
    renderModal();
    const chips = () => motion.played.filter(({ el }) => el.matches('.invite-modal__chip')).map(({ el }) => el.textContent);
    expect(chips()).toEqual([]);
    await user.type(screen.getByPlaceholderText('Add recipient email'), 'bo@ucsc.edu{Enter}');
    expect(chips()).toEqual(['bo@ucsc.edu']);

    const ada = screen.getByRole('button', { name: 'Remove ada@ucsc.edu' });
    await user.click(ada);
    expect(leaving(ada)).toBe(true);
    expect(screen.getByRole('button', { name: 'Send 1 invitation' })).toBeInTheDocument();
    await motion.finish();
    expect(ada).not.toBeInTheDocument();
    expect(chips()).toEqual(['bo@ucsc.edu']);
  });

  it('has the chips of a restored draft there at once, in place of the others', async () => {
    draft({ cc: ['cc@ucsc.edu'] });
    const user = userEvent.setup();
    renderModal();
    await user.click(screen.getByRole('button', { name: 'Restore draft' }));
    expect(screen.queryByRole('button', { name: 'Remove ada@ucsc.edu' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove bo@ucsc.edu' })).toBeInTheDocument();
    expect(motion.played.filter(({ el }) => el.matches('.invite-modal__chip'))).toEqual([]);
  });

  it('keeps the words of an address error, and of the link panel, while they leave', async () => {
    const user = userEvent.setup();
    renderModal();
    const box = screen.getByPlaceholderText('Add recipient email');
    await user.type(box, 'nope{Enter}');
    const error = screen.getByText('Enter a valid email address');
    await user.type(box, 'x');
    expect(leaving(error)).toBe(true);
    expect(error).toHaveTextContent('Enter a valid email address');

    writeMessage('Read the <a href="https://old.example/a">Syllabus</a>');
    await user.click(screen.getByRole('link', { name: 'Syllabus' }));
    const panel = screen.getByRole('dialog', { name: 'Edit link' });
    expect(within(panel).getByRole('textbox', { name: 'Text' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(leaving(panel)).toBe(true);
    expect(panel).toHaveAccessibleName('Edit link');
    expect(within(panel).getByRole('textbox', { name: 'Text' })).toHaveValue('Syllabus');
  });

  it('folds the row that puts a token back in and out, with its button in it, and not on each key', async () => {
    const user = userEvent.setup();
    renderModal();
    writeMessage(editor().innerHTML.replace(/<span[^>]*data-token="ACCESS_CODE".*?<\/span>/, ''));
    const button = screen.getByRole('button', { name: 'Access code' });
    await motion.finish();
    for (const more of ['a', 'b']) writeMessage(`${editor().innerHTML}${more}`);
    expect(screen.getByRole('button', { name: 'Access code' })).toBe(button);
    expect(leaving(button)).toBe(false);

    await user.click(button);
    expect(leaving(button)).toBe(true);
    await motion.finish();
    expect(button).not.toBeInTheDocument();
  });
});
