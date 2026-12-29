import React, { useId, useRef, useState } from 'react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Modal } from '@/components/Modal/Modal';
import { Textarea } from '@/components/Textarea/Textarea';
import { api } from '@/lib/api';
import './RequestModal.scss';

const MAX_MESSAGE_LENGTH = 500;

interface RequestModalProps {
  isOpen: boolean;
  projectId: string;
  onClose: () => void;
  onSuccess?: (requestId: string) => void;
}

/** Asks to join a project, with a message for its managers if you like. */
const RequestModal: React.FC<RequestModalProps> = ({ isOpen, projectId, onClose, onSuccess }) => {
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formId = useId();
  const messageRef = useRef<HTMLTextAreaElement>(null);

  // Each opening starts empty. Cleared then, not on closing: the dialog still shows the text while it leaves.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setMessage('');
      setError(null);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (message.length > MAX_MESSAGE_LENGTH) {
      messageRef.current?.focus(); // the field says how far over it is
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.requestJoinProject(projectId, message);
      onSuccess?.(res.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Project Request"
      closeDisabled={loading}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={loading} loadingLabel="Sending…">
            Send request
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit}>
        <Alert tone="error" className="request-modal__error" open={error !== null}>
          {error}
        </Alert>
        <Textarea
          ref={messageRef}
          label="Add a message"
          optional
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Introduce yourself or say why you'd like to join..."
          rows={5}
          maxLength={MAX_MESSAGE_LENGTH}
          disabled={loading}
        />
      </form>
    </Modal>
  );
};

export default RequestModal;
