import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MessageComposer } from '../components/MessageComposer';

/** jsdom does no layout, so report 20px of content per line for the composer to measure. */
function measureLines(input: HTMLTextAreaElement) {
  Object.defineProperty(input, 'scrollHeight', {
    configurable: true,
    get: () => 20 * input.value.split('\n').length,
  });
}

describe('MessageComposer', () => {
  it('grows with the message and shrinks back once it is sent', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<MessageComposer onSend={onSend} />);
    const input = screen.getByPlaceholderText<HTMLTextAreaElement>('Send a message...');
    measureLines(input);

    fireEvent.change(input, { target: { value: 'one\ntwo\nthree' } });
    expect(input.style.height).toBe('60px');

    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith('one\ntwo\nthree'));
    await waitFor(() => expect(input.style.height).toBe('20px'));
  });

  const emoji = String.fromCodePoint(0x1f600);
  it.each([
    ['holds back spaces and line breaks only', '  \n  ', false],
    ['sends 1,024 characters, an emoji counting as one', 'a'.repeat(1023) + emoji, true],
    ['holds back 1,025 characters', 'a'.repeat(1024) + emoji, false],
  ])('%s', async (_what, text, sends) => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<MessageComposer onSend={onSend} />);
    const input = screen.getByPlaceholderText('Send a message...');
    fireEvent.change(input, { target: { value: text } });
    const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Send' });
    expect(send.disabled).toBe(!sends);
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(send).toHaveTextContent(/^Send$/));
    expect(onSend.mock.calls).toEqual(sends ? [[text]] : []);
  });
});
