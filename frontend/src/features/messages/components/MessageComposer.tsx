import React, { useLayoutEffect, useRef, useState } from 'react';
import { Fade } from './Fade';

interface Props {
  /** Disabled when conversation is read-only (can_send=false). */
  disabled?: boolean;
  /** Banner text when disabled — e.g., "You no longer share a class with X." */
  disabledReason?: string;
  /** Send handler — should resolve when the POST completes. */
  onSend: (body: string) => Promise<void>;
  /** The unsent text kept for this conversation: what the box opens with. */
  initialBody?: () => string;
  /** Told of every change to the unsent text, a failed send's return included, even once unmounted. */
  onBodyChange?: (text: string) => void;
}

const MAX_CODEPOINTS = 1024;

/**
 * Counts Unicode code points, as the backend does: its send model caps `body` at
 * max_length=1024 (backend/app/messages/models.py), and Python measures a str in code points.
 */
const codePointLength = (s: string) => [...s].length;

export const MessageComposer: React.FC<Props> = ({
  disabled, disabledReason, onSend, initialBody, onBodyChange,
}) => {
  const [body, setBody] = useState(() => initialBody?.() ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Grow the box with the message (the stylesheet caps it, then it scrolls). Measure from
  // `auto` so it also shrinks; the offset/client difference adds the border back.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
  }, [body]);

  const changeBody = (text: string) => {
    setBody(text);
    onBodyChange?.(text);
  };

  const length = codePointLength(body);
  const canSend =
    !disabled && !pending && body.trim().length > 0 && length <= MAX_CODEPOINTS;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    const captured = body;
    changeBody('');
    setPending(true);
    setError(null);
    try {
      await onSend(captured);
    } catch (err) {
      // The conversation may have been left and opened again, with new text in its box: keep both.
      changeBody([captured, initialBody?.()].filter(Boolean).join('\n'));
      setError((err as Error).message || 'Couldn\'t send. Try again.');
    } finally {
      setPending(false);
    }
  };

  if (disabled) {
    return (
      <div className="messages-composer messages-composer--disabled">
        {disabledReason ?? 'This conversation is read-only.'}
      </div>
    );
  }

  return (
    <form className="messages-composer" onSubmit={handleSubmit}>
      <textarea
        ref={inputRef}
        className="messages-composer__input"
        value={body}
        onChange={e => changeBody(e.target.value)}
        placeholder="Send a message..."
        rows={1}
        disabled={pending}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSubmit(e);
          }
        }}
      />
      <div className="messages-composer__footer">
        <span
          className={`messages-composer__counter ${
            length > MAX_CODEPOINTS ? 'messages-composer__counter--over' : ''
          }`}
        >
          {length} / {MAX_CODEPOINTS}
        </span>
        <Fade open={error !== null} role="alert" className="messages-composer__error">{error}</Fade>
        <button type="submit" disabled={!canSend} className="messages-composer__send">
          {pending ? 'Sending…' : 'Send'}
        </button>
      </div>
    </form>
  );
};
