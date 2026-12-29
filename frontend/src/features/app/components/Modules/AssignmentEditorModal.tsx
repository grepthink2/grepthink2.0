import React, { useEffect, useRef, useState } from 'react';
import { parse, isValid } from 'date-fns';
import { Link } from 'react-router-dom';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { InlineConfirm } from '@/components/ConfirmDialog/ConfirmDialog';
import { DatePickerField } from '@/components/DatePickerField/DatePickerField';
import { DATETIME_FORMAT } from '@/components/DatePickerField/dateFormats';
import { Drawer } from '@/components/Drawer/Drawer';
import { Fold } from '@/components/Fold/Fold';
import { settled } from '@/components/hooks/motion';
import { useHeld } from '@/components/hooks/usePresence';
import { Input } from '@/components/Input/Input';
import { RadioGroup } from '@/components/RadioGroup/RadioGroup';
import { pickerTextToIso, toPickerText } from '@/lib/dateUtils';
import { useNow } from '@/lib/useNow';
import { useAlive } from '@features/app/hooks/useAlive';
import { assignmentKind } from '@features/app/assignmentKind';
import { type Assignment, type AssignmentStatus } from './AssignmentList';
import './AssignmentEditorModal.scss';

// ── Types ──────────────────────────────────────────────────────
type EditorStatus = 'draft' | 'published';

interface AssignmentEditorModalProps {
  assignment: Assignment | null;
  onClose: () => void;
  onSave?: (
    id: string,
    data: {
      name: string;
      openDate: string;
      dueDate: string;
      status: EditorStatus;
      /** DATETIME_FORMAT text; null clears a window that was set; undefined leaves it untouched. */
      acceptUntil?: string | null;
    },
  ) => void | Promise<void>;
  onDelete?: (id: string) => void | Promise<void>;
}

const toEditorStatus = (s: AssignmentStatus): EditorStatus =>
  s === 'draft' ? 'draft' : 'published';

// ── Component ──────────────────────────────────────────────────
const AssignmentEditorModal: React.FC<AssignmentEditorModalProps> = ({
  assignment,
  onClose,
  onSave,
  onDelete,
}) => {
  // While the drawer leaves it goes on showing the assignment it was opened on.
  const shown = useHeld(assignment);

  const [name,         setName]         = useState(assignment?.title ?? '');
  const [openDate,     setOpenDate]     = useState(assignment?.openDate ?? '');
  const [dueDate,      setDueDate]      = useState(assignment?.dueDatetime ?? '');
  const [status,       setStatus]       = useState<EditorStatus>(() =>
    assignment ? toEditorStatus(assignment.status) : 'published',
  );
  const [acceptUntil,  setAcceptUntil]  = useState(toPickerText(assignment?.acceptUntil));
  const [isSubmitting,   setIsSubmitting]   = useState(false);
  const [isDeleting,     setIsDeleting]     = useState(false);
  const [confirmDelete,  setConfirmDelete]  = useState(false);
  const [error,          setError]          = useState<string | null>(null);

  // Snapshot of original values — used to detect dirty state
  const [origName,     setOrigName]     = useState(name);
  const [origOpenDate, setOrigOpenDate] = useState(openDate);
  const [origDueDate,  setOrigDueDate]  = useState(dueDate);
  const [origStatus,   setOrigStatus]   = useState(status);
  const [origAcceptUntil, setOrigAcceptUntil] = useState(acceptUntil);

  // The modal stays mounted between openings (lazyModal), so load the chosen
  // assignment into the form whenever a different one opens.
  const [loadedId, setLoadedId] = useState(assignment?.id);
  if (assignment?.id !== loadedId) {
    setLoadedId(assignment?.id);
    if (assignment) {
      const n  = assignment.title;
      const od = assignment.openDate ?? '';
      const dd = assignment.dueDatetime ?? '';
      const st = toEditorStatus(assignment.status);
      const au = toPickerText(assignment.acceptUntil);
      setName(n);  setOrigName(n);
      setOpenDate(od); setOrigOpenDate(od);
      setDueDate(dd);  setOrigDueDate(dd);
      setStatus(st);   setOrigStatus(st);
      setAcceptUntil(au); setOrigAcceptUntil(au);
      setError(null);
      setConfirmDelete(false);
      setIsDeleting(false);
    }
  }

  // A published assignment's deadline is fixed once it passes (the backend refuses a moved due date
  // or an unpublish), so a late-submission window takes the due date's place. A draft can always be
  // rescheduled, so it is never frozen.
  const now = useNow(30000);
  const deadlinePassed =
    shown?.status !== 'draft' && Boolean(shown?.dueAt) && new Date(shown!.dueAt!) <= now;

  // A custom assignment has nothing to show students until its form is published.
  const needsForm = assignmentKind(shown?.assignmentType) === 'custom' && shown?.form?.status !== 'published';

  const isDirty =
    name.trim() !== origName.trim() ||
    openDate    !== origOpenDate    ||
    dueDate     !== origDueDate     ||
    status      !== origStatus      ||
    acceptUntil !== origAcceptUntil;

  const busy = isSubmitting || isDeleting;

  // One that went while it was saving closes nothing: another may be open by then.
  const alive = useAlive();
  const lateRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // The message opens at the end of the body, which may be scrolled away from it.
  useEffect(() => {
    const box = errorRef.current;
    if (error === null || !box?.parentElement) return undefined;
    let current = true;
    void settled(box.parentElement).then(() => {
      if (current) box.scrollIntoView?.({ block: 'nearest' });
    });
    return () => {
      current = false;
    };
  }, [error]);

  /** The confirm leaves, so what it held of the focus goes back to the button that opened it. */
  const cancelDelete = () => {
    setConfirmDelete(false);
    deleteRef.current?.focus();
  };

  const handleSave = async () => {
    setError(null);
    if (!name.trim()) { setError('Assignment name is required');  return; }
    if (!openDate)    { setError('Open date & time is required'); return; }
    if (!dueDate)     { setError('Due date & time is required');  return; }

    const openParsed = parse(openDate, DATETIME_FORMAT, new Date());
    const dueParsed  = parse(dueDate,  DATETIME_FORMAT, new Date());
    if (isValid(openParsed) && isValid(dueParsed) && dueParsed < openParsed) {
      setError('Due date must be on or after open date'); return;
    }
    // A cleared time box leaves the day alone in the field ("2026-10-22 ").
    if (acceptUntil && pickerTextToIso(acceptUntil) === null) {
      setError('Late-submission date & time is incomplete'); return;
    }

    setIsSubmitting(true);
    try {
      await onSave?.(assignment!.id, {
        name: name.trim(),
        openDate,
        dueDate,
        status,
        // Only a changed window is sent: new text sets it, an emptied one (null) clears the saved
        // window, and an untouched one is left out so it is never rewritten.
        acceptUntil: acceptUntil === origAcceptUntil ? undefined : acceptUntil ? acceptUntil : null,
      });
      if (alive.current) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save assignment');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setError(null);
    setIsDeleting(true);
    try {
      await onDelete?.(assignment!.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete assignment');
      setIsDeleting(false);
      cancelDelete();
    }
  };

  const openDateObj = openDate ? parse(openDate, DATETIME_FORMAT, now) : undefined;

  return (
    <Drawer
      open={assignment !== null}
      onClose={onClose}
      closeDisabled={busy}
      title="Edit Assignment"
      subtitle={<>Update the details for <strong>{shown?.title}</strong></>}
      footer={(
        <div className="aem__footer">
          {onDelete && (
            <InlineConfirm
              open={confirmDelete}
              className="aem__confirm"
              message={<>Delete “{shown?.title}”? You can’t undo this.</>}
              confirmLabel="Yes, delete"
              cancelLabel="Keep it"
              busy={isDeleting}
              onConfirm={handleDelete}
              onCancel={cancelDelete}
            />
          )}
          <div className="aem__actions">
            {onDelete && (
              <Button
                ref={deleteRef}
                variant="outline"
                className="aem__delete"
                aria-expanded={confirmDelete}
                // Not disabled while it deletes: a delete that fails gives focus back here.
                onClick={() => { if (!isDeleting) setConfirmDelete(!confirmDelete); }}
                disabled={isSubmitting}
              >
                Delete
              </Button>
            )}
            <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button
              onClick={handleSave}
              loading={isSubmitting}
              loadingLabel="Saving…"
              disabled={isDeleting || !isDirty || !name.trim() || !openDate || !dueDate}
            >
              Save
            </Button>
          </div>
        </div>
      )}
    >
      <Input
        label="Assignment Name"
        placeholder="e.g., Team Status Report 1"
        value={name}
        onChange={e => setName(e.target.value)}
      />

      <div className="aem__section">
        <div className="aem__fields">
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
            disabled={deadlinePassed}
            disabledBefore={openDateObj && isValid(openDateObj) ? openDateObj : undefined}
          />
        </div>

        {/* The clock can open this while the drawer is up. It takes no focus. */}
        <Fold open={deadlinePassed}>
          <div className="aem__late">
            <p className="aem__hint">
              The deadline has passed. Set a late-submission window instead of moving the due date; late work
              stays marked late.
            </p>
            <DatePickerField
              ref={lateRef}
              label="Accept late submissions until"
              value={acceptUntil}
              onChange={setAcceptUntil}
              showTime
              disabledBefore={shown?.dueAt ? new Date(shown.dueAt) : undefined}
            />
            <Fold open={acceptUntil !== ''}>
              <button
                type="button"
                className="aem__remove-window-btn"
                onClick={() => {
                  // The button goes with the window, so its focus goes to the field first.
                  lateRef.current?.focus();
                  setAcceptUntil('');
                }}
              >
                Remove late window
              </button>
            </Fold>
          </div>
        </Fold>
      </div>

      <RadioGroup
        className="aem__section"
        legend="Status"
        variant="card"
        value={status}
        onChange={(value) => setStatus(value as EditorStatus)}
        options={[
          {
            value: 'draft',
            label: 'Draft',
            description: deadlinePassed
              ? 'A closed assignment can no longer be unpublished; delete it instead'
              : 'Assignment is saved but not visible to students',
            disabled: deadlinePassed,
          },
          {
            value: 'published',
            label: 'Published',
            description: needsForm
              ? 'Publish the form first'
              : 'Assignment is live and students can submit once the open date passes',
            disabled: needsForm,
          },
        ]}
      />
      {needsForm && shown && (
        <p className="aem__hint">
          Its questions are not published yet.{' '}
          <Link to={`/app/forms/assignment/${shown.id}`} state={{ assignmentName: shown.title }}>Go to the form</Link>
        </p>
      )}

      <Alert ref={errorRef} open={error !== null} tone="error" className="aem__error">{error}</Alert>
    </Drawer>
  );
};

export default AssignmentEditorModal;
