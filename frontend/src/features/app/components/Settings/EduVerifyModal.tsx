import React, { useState, useRef, useEffect } from 'react';
import { useHeld } from '@/components/hooks/usePresence';
import { Modal } from '@/components/Modal/Modal';
import { DrawnCheck } from '@/components/SwapLabel/SwapLabel';
import { api } from '@/lib/api';
import { GapFold } from '@features/app/components/Classes/GapFold';
import '@features/app/components/Classes/JoinClassModal.scss';

interface EduVerifyModalProps {
  isOpen: boolean;
  eduEmail: string;
  onVerified: () => void;
  onClose: () => void;
  /** Shows the arrow back to Settings, for when that is what this opened from. Not on sign-up, which is a page. */
  onBack?: () => void;
  /**
   * The server has no mail settings (a developer machine), so it wrote the code to its
   * log instead of emailing it. Deployments answer 503 in that case and never get here.
   */
  codeWasLogged?: boolean;
}

const EduVerifyModal: React.FC<EduVerifyModalProps> = ({
  isOpen,
  eduEmail,
  onVerified,
  onClose,
  onBack,
  codeWasLogged = false,
}) => {
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const verifiedTimer = useRef<number | undefined>(undefined);
  // The caller clears the address as it closes the dialog, which still names it as it leaves.
  const shownEmail = useHeld(isOpen ? eduEmail : null);

  // Reset state each time the modal opens: adjusted during render when isOpen flips.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setCode(['', '', '', '', '', '']);
      setError(null);
      setSuccess(false);
    }
  }

  // A refused code is typed again from the first box, which takes focus only once it is enabled.
  useEffect(() => {
    if (error && !submitting) inputRefs.current[0]?.focus();
  }, [error, submitting]);

  const finish = () => {
    window.clearTimeout(verifiedTimer.current);
    onVerified();
    onClose();
  };

  const submit = async (codeStr: string) => {
    setSubmitting(true);
    setError(null);
    try {
      await api.verifyEduEmail(eduEmail, codeStr);
      setSuccess(true);
      verifiedTimer.current = window.setTimeout(finish, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid code. Please try again.');
      setCode(['', '', '', '', '', '']);
    } finally {
      setSubmitting(false);
    }
  };

  const handleChange = (index: number, value: string) => {
    if (value && !/^\d$/.test(value)) return;
    const next = [...code];
    next[index] = value;
    setCode(next);
    if (value && index < 5) inputRefs.current[index + 1]?.focus();
    if (next.every((c) => c !== '')) {
      submit(next.join(''));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const chars = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6).split('');
    if (!chars.length) return;
    const next = [...code];
    chars.forEach((c, i) => { if (i < 6) next[i] = c; });
    setCode(next);
    const nextEmpty = next.findIndex((c) => c === '');
    if (nextEmpty !== -1) {
      inputRefs.current[nextEmpty]?.focus();
    } else {
      inputRefs.current[5]?.focus();
      if (next.every((c) => c !== '')) submit(next.join(''));
    }
  };

  return (
    <Modal
      open={isOpen}
      // Closed before it closes itself, a verified address still counts.
      onClose={success ? finish : onClose}
      onBack={onBack && (success ? finish : onBack)}
      backLabel="Back to Settings"
      closeDisabled={submitting}
      variant="message"
      title="Verify school email"
      subtitle={<>Enter the 6-digit code sent to<br /><strong>{shownEmail}</strong></>}
      width={500}
      className="join-class-modal"
    >
      <div className="join-class-modal__content">
        {codeWasLogged && (
          <p className="join-class-modal__subtitle">
            This server has no email settings, so the code was written to the backend log instead.
          </p>
        )}

        <GapFold open={error !== null} gap="after">
          <div className="join-class-modal__error" role="alert">{error}</div>
        </GapFold>

        {/* The boxes keep their place under "Email verified!", so nothing moves. */}
        <div className="join-class-modal__code-slot">
          <div className={`join-class-modal__code-container${success ? ' join-class-modal__code-container--done' : ''}`}>
            {code.map((char, i) => (
              <input
                key={i}
                ref={(el) => { inputRefs.current[i] = el; }}
                type="text"
                inputMode="numeric"
                maxLength={1}
                className="join-class-modal__code-input"
                value={char}
                onChange={(e) => handleChange(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                onPaste={handlePaste}
                disabled={submitting || success}
                autoComplete="off"
                data-autofocus={i === 0 || undefined} // all there is to do here, so a touch screen opens on it too
              />
            ))}
          </div>
          {success && (
            <div className="join-class-modal__success join-class-modal__success--verified" role="status">
              <DrawnCheck />
              Email verified!
            </div>
          )}
        </div>

        <GapFold open={submitting}>
          <p className="join-class-modal__status">Verifying…</p>
        </GapFold>
      </div>
    </Modal>
  );
};

export default EduVerifyModal;
