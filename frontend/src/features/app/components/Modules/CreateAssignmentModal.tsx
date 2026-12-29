import React, { useState } from 'react';
import { parse, isValid } from 'date-fns';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { DatePickerField } from '@/components/DatePickerField/DatePickerField';
import { DATETIME_FORMAT } from '@/components/DatePickerField/dateFormats';
import { Input } from '@/components/Input/Input';
import { Modal } from '@/components/Modal/Modal';
import { RadioGroup } from '@/components/RadioGroup/RadioGroup';
import { useNow } from '@/lib/useNow';
import { useAlive } from '@features/app/hooks/useAlive';
import './CreateAssignmentModal.scss';

export type AssignmentTemplate = 'Team Status Report' | 'Project Interest Form' | 'Post Feedback' | 'Custom form';
export type CreateAssignmentStatus = 'draft' | 'published';

const ASSIGNMENT_TEMPLATES: AssignmentTemplate[] = [
  'Team Status Report',
  'Project Interest Form',
  'Post Feedback',
  'Custom form',
];

/** What a template is, where its name does not say it. */
const TEMPLATE_ABOUT: Partial<Record<AssignmentTemplate, string>> = {
  'Custom form': 'Your own questions, built from blocks.',
};

interface CreateAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateAssignment?: (data: {
    name: string;
    openDate: string;
    dueDate: string;
    template: AssignmentTemplate;
    status: CreateAssignmentStatus;
  }) => void | Promise<void>;
}

const CreateAssignmentModal: React.FC<CreateAssignmentModalProps> = ({
  isOpen,
  onClose,
  onCreateAssignment,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState<AssignmentTemplate>('Team Status Report');
  const [assignmentName, setAssignmentName] = useState('');
  const [openDate, setOpenDate] = useState('');
  const [dueDate, setDueDate]   = useState('');
  const [status, setStatus] = useState<CreateAssignmentStatus>('draft');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The reference date the open date is parsed against.
  const now = useNow(60000);
  // One that went while it was saving closes nothing: another may be open by then.
  const alive = useAlive();

  // A created assignment's answers stay in the dialog while it leaves, and are cleared as it next opens. One closed
  // without creating keeps them.
  const [created, setCreated] = useState(false);
  if (isOpen && created) {
    setCreated(false);
    setAssignmentName('');
    setOpenDate('');
    setDueDate('');
    setStatus('draft');
  }

  const handleCreateAssignment = async () => {
    setError(null);
    if (!assignmentName.trim()) { setError('Assignment name is required');    return; }
    if (!openDate)               { setError('Open date & time is required');   return; }
    if (!dueDate)                { setError('Due date & time is required');    return; }

    const openParsed = parse(openDate, DATETIME_FORMAT, new Date());
    const dueParsed  = parse(dueDate,  DATETIME_FORMAT, new Date());
    if (isValid(openParsed) && isValid(dueParsed) && dueParsed < openParsed) {
      setError('Due date must be on or after open date'); return;
    }

    setIsSubmitting(true);
    try {
      await onCreateAssignment?.({
        name: assignmentName.trim(),
        openDate,
        dueDate,
        template: selectedTemplate,
        // It has no questions yet, so there is nothing to publish.
        status: custom ? 'draft' : status,
      });
      setCreated(true);
      if (alive.current) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create assignment');
    } finally {
      setIsSubmitting(false);
    }
  };

  const custom = selectedTemplate === 'Custom form';
  const openDateObj = openDate ? parse(openDate, DATETIME_FORMAT, now) : undefined;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      closeDisabled={isSubmitting}
      title="Create Assignment"
      footer={(
        <div className="create-assignment-modal__footer">
          <Alert open={error !== null} tone="error" className="create-assignment-modal__error">{error}</Alert>
          <div className="create-assignment-modal__actions">
            <Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
            <Button
              onClick={handleCreateAssignment}
              loading={isSubmitting}
              loadingLabel="Creating…"
              disabled={!assignmentName.trim() || !openDate || !dueDate}
            >
              Create Assignment
            </Button>
          </div>
        </div>
      )}
    >
      <div className="create-assignment-modal__content">
        {/* Select Template */}
        <div className="create-assignment-modal__field">
          <h3 className="create-assignment-modal__label">Select Template</h3>
          <div className="create-assignment-modal__template-buttons">
            {ASSIGNMENT_TEMPLATES.map((template) => (
              <button
                key={template}
                type="button"
                aria-pressed={selectedTemplate === template}
                className={`create-assignment-modal__template-button${selectedTemplate === template ? ' active' : ''}`}
                onClick={() => setSelectedTemplate(template)}
              >
                {template}
                {TEMPLATE_ABOUT[template] && (
                  <span className="create-assignment-modal__template-about">{TEMPLATE_ABOUT[template]}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Assignment Details */}
        <div className="create-assignment-modal__field">
          <h3 className="create-assignment-modal__label">Assignment Details</h3>
          <div className="create-assignment-modal__details">
            <Input
              label="Assignment Name"
              placeholder="e.g., Team Status Report 1"
              value={assignmentName}
              onChange={e => setAssignmentName(e.target.value)}
            />

            <DatePickerField
              label="Open Date & Time"
              value={openDate}
              onChange={setOpenDate}
              showTime
            />

            <DatePickerField
              label="Due Date & Time"
              value={dueDate}
              onChange={setDueDate}
              showTime
              disabledBefore={openDateObj && isValid(openDateObj) ? openDateObj : undefined}
            />
          </div>
        </div>

        {custom ? (
          <p className="create-assignment-modal__draft">It starts as a draft. You publish it from its form.</p>
        ) : (
          <RadioGroup
            legend="Status"
            variant="card"
            value={status}
            onChange={(value) => setStatus(value as CreateAssignmentStatus)}
            options={[
              { value: 'draft', label: 'Draft', description: 'Saved but not visible to students' },
              { value: 'published', label: 'Published', description: 'Live for students once the open date passes' },
            ]}
          />
        )}
      </div>
    </Modal>
  );
};

export default CreateAssignmentModal;
