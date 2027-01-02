import { useEffect, useId, useState } from 'react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { Modal } from '@/components/Modal/Modal';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { api, type ApiRosterUploadResult } from '@/lib/api';
import { uploadQuestion, type UploadQuestion } from './rosterUpload';
import './RosterUploadDialog.scss';

interface RosterUploadDialogProps {
  open: boolean;
  classId: string;
  file: File;
  onClose: () => void;
  /** The roster is in. The dialog stays, still busy, until what this returns has settled. */
  onUploaded: (result: ApiRosterUploadResult) => Promise<void>;
}

/** What the API last said of the file, and the sections to take off that it was asked with. */
interface Told {
  asked: readonly string[] | null;
  answer: ApiRosterUploadResult | null;
  refusal: string | null;
}

/** A browser won't read a file that was saved again after it was picked, so sending the same one again can't work. */
async function canStillRead(file: File): Promise<boolean> {
  try {
    await file.slice(0, 1).arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

/** Sends the file, and answers with what came back or with the reason nothing did. */
async function send(
  classId: string, file: File, options: { dryRun?: boolean; removeSections?: string[] },
): Promise<{ answer: ApiRosterUploadResult } | { reason: string }> {
  try {
    return { answer: await api.uploadClassRoster(classId, file, options) };
  } catch (err) {
    if (!(await canStillRead(file))) return { reason: 'The file has changed since you chose it. Cancel, and choose it again.' };
    return { reason: err instanceof Error ? err.message : 'Failed to upload roster' };
  }
}

const removing = (sections: readonly string[]) => (sections.length > 0 ? { removeSections: [...sections] } : {});

/**
 * Asks before a roster upload, with what the file would do to this class: the API reads it first (a dry run), and nothing
 * changes until Upload is pressed. A section the file leaves alone can be ticked to come off with it, which asks again.
 * Give each chosen file a dialog of its own (a `key`), so that none starts with the last one's answer.
 */
export default function RosterUploadDialog({ open, classId, file, onClose, onUploaded }: RosterUploadDialogProps) {
  const contentId = useId();
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [told, setTold] = useState<Told>({ asked: null, answer: null, refusal: null });
  const [uploading, setUploading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Only the answer to the last question counts, and none once the dialog has closed.
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    void send(classId, file, { dryRun: true, ...removing(removed) }).then((sent) => {
      if (!current) return;
      setTold((before) => ('reason' in sent
        ? { asked: removed, answer: before.answer, refusal: sent.reason }
        : { asked: removed, answer: sent.answer, refusal: null }));
    });
    return () => {
      current = false;
    };
  }, [open, classId, file, removed]);

  const isAnswered = told.asked === removed;
  const canUpload = isAnswered && told.refusal === null;
  const error = failure ?? (isAnswered ? told.refusal : null);
  const question = told.answer && uploadQuestion(told.answer, removed);

  const toggle = (section: string, isRemoved: boolean) => {
    setFailure(null);
    setRemoved(isRemoved ? [...removed, section] : removed.filter((name) => name !== section));
  };

  const upload = async () => {
    if (!canUpload || uploading) return;
    setUploading(true);
    setFailure(null);
    const sent = await send(classId, file, removing(removed));
    if ('reason' in sent) {
      setFailure(sent.reason);
      setUploading(false);
      return;
    }
    await onUploaded(sent.answer);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Upload ${file.name}?`}
      closeDisabled={uploading}
      glideKey={question ? [...question.notes, question.leaving?.names].join() : 'reading'}
      className="roster-upload"
      aria-describedby={contentId}
      footer={(
        <>
          <Button variant="outline" onClick={onClose} disabled={uploading} data-autofocus>Cancel</Button>
          <Button onClick={() => void upload()} disabled={!canUpload} loading={uploading} loadingLabel="Uploading…">Upload</Button>
        </>
      )}
    >
      <div id={contentId} className="roster-upload__content" aria-live="polite">
        {question && <Question question={question} disabled={uploading} onToggle={toggle} />}
        {!question && error === null && (
          <>
            <span className="gt-visually-hidden">Reading the file…</span>
            <Skeleton width="75%" height={14} />
            <Skeleton width="45%" height={14} />
          </>
        )}
      </div>
      <Alert open={error !== null} tone="error" className="roster-upload__error">{error}</Alert>
    </Modal>
  );
}

interface QuestionProps {
  question: UploadQuestion;
  disabled: boolean;
  onToggle: (section: string, isRemoved: boolean) => void;
}

function Question({ question: { summary, sections, notes, leaving }, disabled, onToggle }: QuestionProps) {
  const id = useId();
  return (
    <>
      {summary && <p className="roster-upload__line">{summary}</p>}
      {sections.length > 0 && (
        <ul className="roster-upload__sections">
          {sections.map(({ name, label, students, fate, removed }, i) => (
            <li key={name} className="roster-upload__section">
              <span id={`${id}-${i}`} className="roster-upload__name">{label}</span>
              <span className="roster-upload__students">{students}</span>
              <span className="roster-upload__fate">{fate}</span>
              {removed !== null && (
                <Checkbox
                  className="roster-upload__remove"
                  label="Remove"
                  aria-labelledby={`${id}-${i}`}
                  checked={removed}
                  disabled={disabled}
                  onChange={(e) => onToggle(name, e.target.checked)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {notes.map((note) => <p key={note} className="roster-upload__line">{note}</p>)}
      {leaving && (
        <div className="roster-upload__leaving">
          <p className="roster-upload__line">{leaving.title}</p>
          <p className="roster-upload__line roster-upload__names">{leaving.names}</p>
          {leaving.hint && <p className="roster-upload__line">{leaving.hint}</p>}
        </div>
      )}
    </>
  );
}
