import React, { useState, useRef, useEffect, useId } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { api } from '@/lib/api';
import { useClass } from '@/lib/classContext';
import './JoinClassModal.scss';

interface JoinClassModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const JoinClassModal: React.FC<JoinClassModalProps> = ({ isOpen, onClose }) => {
  const titleId = useId();
  const [code, setCode] = useState(['', '', '', '', '', '', '', '']);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  // Use setSuccessMessage to display mint green "Successfully enrolled" popup on MyClasses page
  const navigate = useNavigate();
  const { refreshClasses, setSuccessMessage } = useClass();

  // Reset state when modal opens. The modal stays mounted between opens, so
  // this is adjusted during render when isOpen flips rather than in an effect.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setCode(['', '', '', '', '', '', '', '']);
      setError(null);
    }
  }

  useEffect(() => {
    if (isOpen) {
      // Focus first input after a brief delay
      setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 100);
    }
  }, [isOpen]);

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

      setSuccessMessage(
        alreadyEnrolled
          ? `Already enrolled in ${className}`
          : `Successfully enrolled in ${className}`,
      );

      await refreshClasses(false, joinedClassId);
      onClose();
      navigate('/app/browse-projects');
    } catch (err) {
      console.error('Failed to join class:', err);
      setError(err instanceof Error ? err.message : 'Failed to join class');
      // Clear the code on error
      setCode(['', '', '', '', '', '', '', '']);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!isSubmitting) {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="join-class-modal-backdrop" onClick={handleClose}>
      <div
        className="join-class-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="join-class-modal__close"
          onClick={handleClose}
          disabled={isSubmitting}
          aria-label="Close modal"
        >
          <X size={24} />
        </button>

        <div className="join-class-modal__content">
          <h1 className="join-class-modal__title" id={titleId}>Join Class</h1>
          <p className="join-class-modal__subtitle">
            Enter the 8-character class code provided by your instructor
          </p>

          {error && (
            <div className="join-class-modal__error">
              {error}
            </div>
          )}

          <div className="join-class-modal__code-container">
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
              />
            ))}
          </div>

          {isSubmitting && (
            <p className="join-class-modal__status">Joining class...</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default JoinClassModal;
