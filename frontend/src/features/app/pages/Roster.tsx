import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useClass, useSelectedClassRole } from '@/lib/classContext';
import { api, ApiError, type ApiSkippedRosterRow } from '@/lib/api';
import ControlBar from '@features/app/components/Roster/ControlBar';
import RosterList from '@features/app/components/Roster/RosterList';
import PieCharts from '@features/app/components/Roster/PieCharts';
import InviteModal, { type InvitePayload } from '@features/app/components/Roster/InviteModal';
import AddStudentModal, { type AddStudentPayload } from '@features/app/components/Roster/AddStudentModal';
import SkippedRosterRows from '@features/app/components/Roster/SkippedRosterRows';
import RosterTimelineModal from '@features/app/components/Roster/RosterTimelineModal';
import {
  applyFilter,
  applySearch,
  countableStudents,
  isBulkInviteCandidate,
  mapApiRosterStudent,
  rosterTas,
  type FilterOption,
  type UiStudent,
} from '@features/app/components/Roster/rosterTypes';
import './Roster.scss';

interface ActionMessage {
  type: 'success' | 'error';
  text: string;
}

interface UnsendJob {
  jobId: string;
  classId: string;
  secondsLeft: number;
}

/**
 * What the instructor sees when the backend refuses a queued invite as too large or malformed. It
 * answers 422 for more than 500 emails or more than 20 CC or 20 BCC addresses, an address over 254
 * characters or with a line break, a subject over 255 characters or with a line break, or a body
 * over 50 000 (text) or 100 000 (HTML) characters, most often a screenshot pasted into the editor
 * (it becomes a base64 `data:` image). FastAPI's 422 `detail` is a list of field errors, which
 * `ApiError` can only word as "Request failed with status 422".
 */
const INVITE_REFUSED =
  "Couldn't queue the invite. Remove any pasted images, keep the subject to one line under 255 characters, and invite at most 500 students (20 CC and 20 BCC) at a time.";

/** The invite modal's error line for a failed `queueInvite`: any other failure keeps its own words. */
function inviteErrorMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 422) return INVITE_REFUSED;
  return err instanceof Error ? err.message : 'Failed to send invitations';
}

const Roster: React.FC = () => {
  const { selectedClass } = useClass();
  const classRole = useSelectedClassRole();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterOption>('all');
  const [students, setStudents] = useState<UiStudent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<ActionMessage | null>(null);
  const [inviteModal, setInviteModal] = useState<{ initialEmails: string[] } | null>(null);
  const [isSendingInvite, setIsSendingInvite] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [addStudentModalOpen, setAddStudentModalOpen] = useState(false);
  const [isAddingStudent, setIsAddingStudent] = useState(false);
  const [addStudentError, setAddStudentError] = useState<string | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(false);
  /** What the last upload left out, and the class it was for. Stays until dismissed or the next upload. */
  const [skipped, setSkipped] = useState<{ classId: string; rows: ApiSkippedRosterRow[] } | null>(null);
  const [unsendJob, setUnsendJob] = useState<UnsendJob | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsendIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearUnsend = useCallback(() => {
    if (unsendIntervalRef.current) {
      clearInterval(unsendIntervalRef.current);
      unsendIntervalRef.current = null;
    }
    setUnsendJob(null);
  }, []);

  const showMessage = useCallback((type: 'success' | 'error', text: string) => {
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    setActionMessage({ type, text });
    if (type === 'success') {
      dismissTimerRef.current = setTimeout(() => setActionMessage(null), 4000);
    }
  }, []);

  const classId = selectedClass?.id ?? null;
  // The class on screen now, for a reload that answers after another one was opened.
  const openClassId = useRef(classId);
  useEffect(() => {
    openClassId.current = classId;
  }, [classId]);

  /** What came of a change to a class, unless another class has been opened since. */
  const showClassMessage = useCallback((changedClassId: string, type: 'success' | 'error', text: string) => {
    if (openClassId.current === changedClassId) showMessage(type, text);
  }, [showMessage]);

  /** Reloads the roster in place (no loading state) after a change, if its class is still open. */
  const reloadRoster = useCallback(async (changedClassId: string) => {
    let rows: UiStudent[] = [];
    let failure: string | null = null;
    try {
      const roster = await api.getClassRoster(changedClassId);
      rows = roster.students.map(mapApiRosterStudent);
    } catch (err) {
      failure = err instanceof Error ? err.message : 'Failed to load roster';
    }
    if (openClassId.current !== changedClassId) return;
    setStudents(rows);
    setError(failure);
  }, []);

  /** The class whose roster request last settled. */
  const [loadedClassId, setLoadedClassId] = useState<string | null>(null);
  const loading = classId !== null && loadedClassId !== classId;

  // A newly selected class starts with a clear search, filter and error, and without the last class's
  // message. Invitations that can still be unsent keep theirs, which holds the button.
  const [prevClassId, setPrevClassId] = useState(classId);
  if (prevClassId !== classId) {
    setPrevClassId(classId);
    setSearch('');
    setFilter('all');
    setError(null);
    if (!unsendJob || actionMessage?.type === 'error') setActionMessage(null);
    if (!classId) setStudents([]);
  }

  useEffect(() => {
    if (!classId) return;
    let cancelled = false;
    api.getClassRoster(classId)
      .then(({ students: rows }) => {
        if (cancelled) return;
        setStudents(rows.map(mapApiRosterStudent));
        setLoadedClassId(classId);
      })
      .catch((err) => {
        if (cancelled) return;
        setStudents([]);
        setError(err instanceof Error ? err.message : 'Failed to load roster');
        setLoadedClassId(classId);
      });
    return () => {
      cancelled = true;
    };
  }, [classId]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      if (unsendIntervalRef.current) clearInterval(unsendIntervalRef.current);
    };
  }, []);

  // TAs have their own list, without a course status. The filters narrow the student list, so the
  // TA list shows under All Students only. The search narrows the students alone: the TA list
  // always shows in full.
  const filteredStudents = useMemo(
    () => applySearch(applyFilter(countableStudents(students), filter), search),
    [students, filter, search],
  );
  const filteredTas = useMemo(
    () => (filter === 'all' ? rosterTas(students) : []),
    [students, filter],
  );
  // A new search or filter takes the student list back to its first page.
  const pageResetKey = `${filter}|${search}`;
  // While another class loads, `students` still holds the last class's rows.
  const showTaList = !loading && filteredTas.length > 0;

  // None while another class loads: the last class's students must not be invited to it.
  const bulkInviteEmails = useMemo(
    () => (loading ? [] : students.filter(isBulkInviteCandidate).map((s) => s.email)),
    [loading, students],
  );

  const handleUploadRoster = async (file: File) => {
    if (!selectedClass?.id) return;
    if (
      !window.confirm(
        'Uploading a new roster will replace the current one for this class. Continue?',
      )
    ) {
      return;
    }

    setActionMessage(null);
    setSkipped(null);
    try {
      const { inserted_count: added, skipped_rows: rows } = await api.uploadClassRoster(selectedClass.id, file);
      setSkipped({ classId: selectedClass.id, rows });
      await reloadRoster(selectedClass.id);
      showClassMessage(selectedClass.id, 'success', `Roster uploaded: ${added} ${added === 1 ? 'student' : 'students'}.`);
    } catch (err) {
      showClassMessage(selectedClass.id, 'error', err instanceof Error ? err.message : 'Failed to upload roster');
    }
  };

  const handleInviteAll = () => {
    if (!selectedClass?.id) return;
    if (bulkInviteEmails.length === 0) return;
    setModalError(null);
    setInviteModal({ initialEmails: bulkInviteEmails });
  };

  const handleInvite = (student: UiStudent) => {
    setModalError(null);
    setInviteModal({ initialEmails: [student.email] });
  };

  const startUnsendCountdown = useCallback((jobId: string, classId: string) => {
    clearUnsend();
    setUnsendJob({ jobId, classId, secondsLeft: 60 });
    unsendIntervalRef.current = setInterval(() => {
      setUnsendJob((prev) => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) {
          clearInterval(unsendIntervalRef.current!);
          unsendIntervalRef.current = null;
          void reloadRoster(prev.classId);
          setActionMessage(null);
          return null;
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
  }, [clearUnsend, reloadRoster]);

  const handleModalSend = async ({ emails, cc, bcc, subject, body, bodyHtml }: InvitePayload) => {
    if (!selectedClass?.id) return;
    setIsSendingInvite(true);
    setModalError(null);
    try {
      const result = await api.queueInvite(selectedClass.id, emails, subject, body, bodyHtml, cc, bcc);
      setInviteModal(null);
      // Don't use showMessage here — it auto-dismisses after 4s, but we need
      // the banner to stay for the full 60s unsend window.
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      setActionMessage({ type: 'success', text: `${emails.length} invitation${emails.length !== 1 ? 's' : ''} queued.` });
      startUnsendCountdown(result.job_id, selectedClass.id);
    } catch (err) {
      setModalError(inviteErrorMessage(err));
    } finally {
      setIsSendingInvite(false);
    }
  };

  const handleUnsend = async () => {
    if (!unsendJob) return;
    clearUnsend();
    try {
      await api.cancelInvite(unsendJob.classId, unsendJob.jobId);
      showMessage('success', 'Invitations cancelled.');
    } catch (err) {
      showMessage('error', err instanceof Error ? err.message : 'Could not cancel invitations');
    }
  };

  const handleAddStudent = async ({ firstName, lastName, email }: AddStudentPayload) => {
    if (!selectedClass?.id) return;
    setIsAddingStudent(true);
    setAddStudentError(null);
    try {
      await api.addManualRosterStudent(selectedClass.id, {
        first_name: firstName,
        last_name: lastName,
        email,
      });
      await reloadRoster(selectedClass.id);
      setAddStudentModalOpen(false);
      showClassMessage(selectedClass.id, 'success', `${firstName} ${lastName} added to the roster.`);
    } catch (err) {
      setAddStudentError(err instanceof Error ? err.message : 'Failed to add student');
    } finally {
      setIsAddingStudent(false);
    }
  };

  const handleRemove = async (student: UiStudent) => {
    if (!selectedClass?.id) return;
    if (!window.confirm(`Remove ${student.name} from this class?`)) return;

    setActionMessage(null);
    try {
      await api.removeStudentFromClass(selectedClass.id, student.id);
      await reloadRoster(selectedClass.id);
      showClassMessage(selectedClass.id, 'success', `${student.name} removed from the class.`);
    } catch (err) {
      showClassMessage(selectedClass.id, 'error', err instanceof Error ? err.message : 'Failed to remove student');
    }
  };

  const handleDeleteManual = async (student: UiStudent) => {
    if (!selectedClass?.id || !student.rosterEntryId) return;
    if (!window.confirm(`Delete ${student.name} from the roster? This cannot be undone.`)) return;

    setActionMessage(null);
    try {
      await api.deleteManualRosterEntry(selectedClass.id, student.rosterEntryId);
      await reloadRoster(selectedClass.id);
      showClassMessage(selectedClass.id, 'success', `${student.name} removed from the roster.`);
    } catch (err) {
      showClassMessage(selectedClass.id, 'error', err instanceof Error ? err.message : 'Failed to remove student from roster');
    }
  };

  const formatCountdown = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(1, '0')}:${String(s % 60).padStart(2, '0')}`;

  if (!selectedClass) {
    return (
      <div className="roster">
        <div className="roster__empty">
          <h2>No Class Selected</h2>
          <p>Please select a class from the sidebar to view the roster.</p>
        </div>
      </div>
    );
  }

  // Students and TAs get the read-only roster; the class instructor manages it.
  if (classRole !== 'instructor') {
    return (
      <div className="roster">
        <ControlBar
          search={search}
          onSearchChange={setSearch}
          filter={filter}
          onFilterChange={setFilter}
        />
        <div className="roster__lists">
          <RosterList
            key={selectedClass.id}
            students={filteredStudents}
            classLabel={selectedClass.name}
            loading={loading}
            error={error}
            showActions={false}
            pageResetKey={pageResetKey}
          />
          {showTaList && (
            <RosterList
              key={`${selectedClass.id}-tas`}
              group="tas"
              students={filteredTas}
              classLabel={selectedClass.name}
              loading={false}
              error={null}
              showActions={false}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="roster">
      <ControlBar
        search={search}
        onSearchChange={setSearch}
        filter={filter}
        onFilterChange={setFilter}
        notRegisteredCount={bulkInviteEmails.length}
        onInviteAll={handleInviteAll}
        onRosterFileSelected={handleUploadRoster}
        onShowTimeline={() => setTimelineOpen(true)}
        inviteAllLoading={false}
      />
      {actionMessage && (
        <div
          className={`roster__action-message roster__action-message--${actionMessage.type}`}
          role="alert"
        >
          <span>{actionMessage.text}</span>
          {unsendJob && actionMessage.type === 'success' && (
            <button
              className="roster__unsend-btn"
              onClick={handleUnsend}
              type="button"
            >
              Unsend ({formatCountdown(unsendJob.secondsLeft)})
            </button>
          )}
          <button
            className="roster__action-message-dismiss"
            onClick={() => {
              setActionMessage(null);
              clearUnsend();
            }}
            type="button"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}
      {skipped?.classId === selectedClass.id && (
        <SkippedRosterRows rows={skipped.rows} onDismiss={() => setSkipped(null)} className="roster__skipped" />
      )}
      <div className="roster__layout">
        <div className="roster__main roster__lists">
          <RosterList
            key={selectedClass.id}
            students={filteredStudents}
            classLabel={selectedClass.name}
            loading={loading}
            error={error}
            showActions
            pageResetKey={pageResetKey}
            onInvite={handleInvite}
            onRemove={handleRemove}
            onDeleteManual={handleDeleteManual}
            onAddStudent={() => {
              setAddStudentError(null);
              setAddStudentModalOpen(true);
            }}
          />
          {showTaList && (
            <RosterList
              key={`${selectedClass.id}-tas`}
              group="tas"
              students={filteredTas}
              classLabel={selectedClass.name}
              loading={false}
              error={null}
              showActions
              onInvite={handleInvite}
              onRemove={handleRemove}
              onDeleteManual={handleDeleteManual}
            />
          )}
        </div>
        <div className="roster__sidebar">
          <PieCharts students={students} />
        </div>
      </div>

      <InviteModal
        isOpen={inviteModal !== null}
        onClose={() => setInviteModal(null)}
        onSend={handleModalSend}
        initialEmails={inviteModal?.initialEmails ?? []}
        className={selectedClass.name}
        courseCode={selectedClass.course_code ?? ''}
        isSending={isSendingInvite}
        errorMessage={modalError}
      />

      <AddStudentModal
        isOpen={addStudentModalOpen}
        onClose={() => setAddStudentModalOpen(false)}
        onSubmit={handleAddStudent}
        isSubmitting={isAddingStudent}
        errorMessage={addStudentError}
      />

      <RosterTimelineModal
        isOpen={timelineOpen}
        onClose={() => setTimelineOpen(false)}
        classId={selectedClass.id}
      />
    </div>
  );
};

export default Roster;
