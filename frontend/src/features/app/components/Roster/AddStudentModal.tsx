import React, { useId, useState } from 'react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Modal } from '@/components/Modal/Modal';
import './AddStudentModal.scss';

export interface AddStudentPayload {
  firstName: string;
  lastName: string;
  email: string;
}

interface AddStudentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: AddStudentPayload) => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AddStudentModal: React.FC<AddStudentModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  errorMessage,
}) => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const formId = useId();

  // The modal stays mounted while closed, so clear the form as it opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setFirstName('');
      setLastName('');
      setEmail('');
      setTouched(false);
    }
  }

  const trimmedFirst = firstName.trim();
  const trimmedLast = lastName.trim();
  const trimmedEmail = email.trim();
  const emailValid = EMAIL_RE.test(trimmedEmail);
  const isValid = trimmedFirst.length > 0 && trimmedLast.length > 0 && emailValid;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!isValid || isSubmitting) return;
    onSubmit({ firstName: trimmedFirst, lastName: trimmedLast, email: trimmedEmail });
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      closeDisabled={isSubmitting}
      title="Add Student"
      width={420}
      className="add-student-modal"
      footer={(
        <>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button type="submit" form={formId} loading={isSubmitting} loadingLabel="Adding…">Add Student</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={handleSubmit}>
        <div className="add-student-modal__fields">
          <p className="add-student-modal__hint">
            Manually adds a student to the roster with a status of Manual. This
            student stays on the roster even if you upload a new roster file.
          </p>

          <div className="add-student-modal__field">
            <label className="add-student-modal__field-label" htmlFor="add-student-first-name">
              First Name
            </label>
            <input
              id="add-student-first-name"
              className={`add-student-modal__field-input${touched && !trimmedFirst ? ' add-student-modal__field-input--error' : ''}`}
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Jane"
              autoComplete="given-name"
            />
          </div>

          <div className="add-student-modal__field">
            <label className="add-student-modal__field-label" htmlFor="add-student-last-name">
              Last Name
            </label>
            <input
              id="add-student-last-name"
              className={`add-student-modal__field-input${touched && !trimmedLast ? ' add-student-modal__field-input--error' : ''}`}
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Doe"
              autoComplete="family-name"
            />
          </div>

          <div className="add-student-modal__field">
            <label className="add-student-modal__field-label" htmlFor="add-student-email">
              Email
            </label>
            <input
              id="add-student-email"
              className={`add-student-modal__field-input${touched && !emailValid ? ' add-student-modal__field-input--error' : ''}`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane.doe@example.com"
              autoComplete="email"
            />
          </div>
        </div>

        <Alert open={!!errorMessage} tone="error" className="add-student-modal__error">{errorMessage}</Alert>
      </form>
    </Modal>
  );
};

export default AddStudentModal;
