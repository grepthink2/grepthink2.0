import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Modal } from '@/components/Modal/Modal';
import { ToastStack } from '@/components/Toast/Toast';
import { useToasts } from '@/components/Toast/useToasts';
import { api } from '@/lib/api';
import { useClass } from '@/lib/classContext';
import { GapFold } from './GapFold';
import './JoinClassModal.scss';

interface JoinClassModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const JoinClassModal: React.FC<JoinClassModalProps> = ({ isOpen, onClose }) => {
  const [code, setCode] = useState(['', '', '', '', '', '', '', '']);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const navigate = useNavigate();
  const { refreshClasses } = useClass();
  // Shown from here, in the shell, so that it is over the page a join goes to.
  const { toasts, push, dismiss } = useToasts();

  // Reset state when modal opens. The modal stays mounted between opens, so
  // this is adjusted during render when isOpen flips rather than in an effect.
  const [joined, setJoined] = useState(false);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setCode(['', '', '', '', '', '', '', '']);
      setError(null);
      // A join still on its way keeps the boxes shut.
      if (joined) {
        setJoined(false);
        setIsSubmitting(false);
      }
    }
  }

  // A refused code is typed again from the first box, which takes focus only once it is enabled.
  useEffect(() => {
    if (error && !isSubmitting) inputRefs.current[0]?.focus();
  }, [error, isSubmitting]);

  const handleCodeChange = (index: number, value: string) => {
    // Only allow alphanumeric characters (uppercase)
    const upperValue = value.toUpperCase();
    if (value && !/^[A-Z0-9]$/.test(upperValue)) return;
    
    const newCode = [...code];
    newCode[index] = upperValue;
    setCode(newCode);

    // Move to next input if value is entered
    if (value && index < 7) {
      inputRefs.current[index + 1]?.focus();
    }

    // Auto-submit once all 8 characters are filled, whichever box came last
    if (newCode.every(char => char !== '')) {
      handleJoinClass(newCode.join(''));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    // Drop spaces and dashes before cutting to eight, so they never push out the code's end
    const pastedData = e.clipboardData.getData('text').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const chars = pastedData.slice(0, 8).split('');
    
    if (chars.length > 0) {
      const newCode = [...code];
      chars.forEach((char, i) => {
        newCode[i] = char;
      });
      setCode(newCode);
      
      // Focus the next empty input or the last one
      const nextEmptyIndex = newCode.findIndex(c => c === '');
      if (nextEmptyIndex !== -1) {
        inputRefs.current[nextEmptyIndex]?.focus();
      } else {
        inputRefs.current[7]?.focus();
        // Auto-submit if all characters are filled
        if (newCode.every(char => char !== '')) {
          handleJoinClass(newCode.join(''));
        }
      }
    }
  };

  const handleJoinClass = async (courseCode: string) => {
    setIsSubmitting(true);
    setError(null);

    try {
      const response = await api.joinClass(courseCode);
      const joinedClassId = response.class?.id;
      if (!joinedClassId) {
        throw new Error('Joined class but no class id was returned');
      }

      const className = response.class?.name || 'class';
      const alreadyEnrolled = response.message
        ?.toLowerCase()
        .includes('already enrolled');

      await refreshClasses(false, joinedClassId);
      // The code and "Joining class..." stay as they are while the dialog leaves, over the next page.
      setJoined(true);
      onClose();
      navigate('/app/browse-projects');
      push('success', alreadyEnrolled ? `Already enrolled in ${className}` : `Successfully enrolled in ${className}`);
    } catch (err) {
      console.error('Failed to join class:', err);
      setError(err instanceof Error ? err.message : 'Failed to join class');
      // Clear the code on error
      setCode(['', '', '', '', '', '', '', '']);
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        open={isOpen}
        onClose={onClose}
        closeDisabled={isSubmitting}
        variant="message"
        title="Join Class"
        subtitle="Enter the 8-character class code provided by your instructor"
        width={520}
        className="join-class-modal"
      >
        <div className="join-class-modal__content">
          <GapFold open={error !== null} gap="after">
            <div className="join-class-modal__error" role="alert">
              {error}
            </div>
          </GapFold>

          <div className="join-class-modal__code-container" role="group" aria-label="Class code">
            {code.map((char, index) => (
              <input
                key={index}
                ref={el => { inputRefs.current[index] = el; }}
                type="text"
                maxLength={1}
                className="join-class-modal__code-input"
                value={char}
                onChange={(e) => handleCodeChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                disabled={isSubmitting}
                autoComplete="off"
                data-autofocus={index === 0 || undefined} // all there is to do here, so a touch screen opens on it too
                aria-label={`Character ${index + 1} of ${code.length}`}
              />
            ))}
          </div>

          <GapFold open={isSubmitting}>
            <p className="join-class-modal__status">Joining class...</p>
          </GapFold>
        </div>
      </Modal>
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </>
  );
};

export default JoinClassModal;
