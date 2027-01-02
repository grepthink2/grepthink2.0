import React, { Fragment, useState, useMemo, useEffect, useCallback, useId, useRef } from 'react';
import { useClass, useSelectedClassRole } from '@/lib/classContext';
import { api, ApiError, type ApiRosterUploadResult, type ApiSkippedRosterRow } from '@/lib/api';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { FoldList } from '@/components/Fold/Fold';
import { useHeld } from '@/components/hooks/usePresence';
import { TabPanel, Tabs } from '@/components/Tabs/Tabs';
import ControlBar from '@features/app/components/Roster/ControlBar';
import RosterList from '@features/app/components/Roster/RosterList';
import PieCharts from '@features/app/components/Roster/PieCharts';
import InviteModal, { type InvitePayload } from '@features/app/components/Roster/InviteModal';
import AddStudentModal, { type AddStudentPayload } from '@features/app/components/Roster/AddStudentModal';
import SkippedRosterRows from '@features/app/components/Roster/SkippedRosterRows';
import RosterTimelineModal from '@features/app/components/Roster/RosterTimelineModal';
import RosterUploadDialog from '@features/app/components/Roster/RosterUploadDialog';
import { uploadedMessage } from '@features/app/components/Roster/rosterUpload';
import {
  ALL_SECTIONS,
  applyFilter,
  applySearch,
  applySection,
  countableStudents,
  isBulkInviteCandidate,
  mapApiRosterStudent,
  rosterTas,
  sectionFilters,
  type FilterOption,
  type RosterTab,
  type UiStudent,
} from '@features/app/components/Roster/rosterTypes';
import './Roster.scss';

interface ActionMessage {
  type: 'success' | 'error';
  text: string;
}

/** What a ConfirmDialog is asking before it happens. */
interface Ask {
  kind: 'remove' | 'delete';
  student: UiStudent;
}

const FAILED: Record<Ask['kind'], string> = {
  remove: 'Failed to remove student',
  delete: 'Failed to remove student from roster',
};

/** The question for each, with what its button says. */
function askWords(ask: Ask) {
  if (ask.kind === 'remove') {
    return {
      title: `Remove ${ask.student.name} from this class?`,
      message: 'They leave their team, and their requests to join one are cancelled.',
      confirmLabel: 'Remove',
      busyLabel: 'Removing…',
      destructive: true,
    };
  }
  return {
    title: `Delete ${ask.student.name} from the roster?`,
    message: 'This cannot be undone.',
    confirmLabel: 'Delete',
    busyLabel: 'Deleting…',
    destructive: true,
  };
}

/** How long queued invitations can be taken back. */
const UNSEND_SECONDS = 60;

interface Asking {
  ask: Ask;
  /** Why it was refused. The question stays open with it. */
  error: string | null;
}

/** A roster file chosen to upload, and the class it was chosen for. Each choice has an `id`, and a dialog of its own. */
interface Upload {
  id: number;
  classId: string;
  file: File;
}

/** Invitations sent together, while they can still be taken back. */
interface UnsendJob {
  jobId: string;
  classId: string;
  count: number;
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
  const tabsId = useId();
  const [tab, setTab] = useState<RosterTab>('students');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterOption>('all');
  const [section, setSection] = useState(ALL_SECTIONS);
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
  const [unsendJobs, setUnsendJobs] = useState<UnsendJob[]>([]);
  const [asking, setAsking] = useState<Asking | null>(null);
  const shownAsk = useHeld(asking);
  const [upload, setUpload] = useState<Upload | null>(null);
  const shownUpload = useHeld(upload);
  const uploads = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** The question on screen was answered and done, so the row it was asked from may have gone. */
  const askDone = useRef(false);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The countdown of each of `unsendJobs`, by its job. */
  const unsendIntervals = useRef(new Map<string, ReturnType<typeof setInterval>>());

  const clearUnsend = useCallback((jobId: string) => {
    clearInterval(unsendIntervals.current.get(jobId));
    unsendIntervals.current.delete(jobId);
    setUnsendJobs((jobs) => jobs.filter((job) => job.jobId !== jobId));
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

  // A newly selected class starts on its students, with a clear search, filter and error, and without the last class's
  // message. Invitations that can still be unsent keep theirs.
  const [prevClassId, setPrevClassId] = useState(classId);
  if (prevClassId !== classId) {
    setPrevClassId(classId);
    setTab('students');
    setSearch('');
    setFilter('all');
    setSection(ALL_SECTIONS);
    setError(null);
    setAsking(null);
    setUpload(null);
    setActionMessage(null);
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
    const intervals = unsendIntervals.current;
    return () => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      intervals.forEach((interval) => clearInterval(interval));
    };
  }, []);

  // TAs have their own tab, without a course status. The search is shared and narrows the open list;
  // the status filter narrows the students alone.
  const allStudents = useMemo(() => countableStudents(students), [students]);
  const allTas = useMemo(() => rosterTas(students), [students]);
  // Sections are for the class's staff. None while another class loads (`students` still holds the last one's rows).
  const seesSections = classRole === 'instructor' || classRole === 'ta';
  const sections = useMemo(
    () => (seesSections && !loading ? sectionFilters(students) : []),
    [seesSections, loading, students],
  );
  // An upload can take the chosen section off the roster: the list is whole again then.
  const chosen = sections.find(({ value }) => value === section && value !== ALL_SECTIONS);
  const openSection = chosen?.value ?? ALL_SECTIONS;
  const filteredStudents = useMemo(
    () => applySearch(applyFilter(applySection(allStudents, openSection), filter), search),
    [allStudents, openSection, filter, search],
  );
  const filteredTas = useMemo(() => applySearch(allTas, search), [allTas, search]);
  // A new search or filter takes the student list back to its first page.
  const pageResetKey = `${openSection}|${filter}|${search}`;

  // The whole class whatever the search says, and dropped students left out, as in Roster Count. None
  // while another class loads (`students` still holds the last one's rows) or after a failed read.
  const tabs = useMemo(() => {
    const known = !loading && !error;
    const enrolled = allStudents.filter((s) => s.classStatus !== 'dropped').length;
    const countOf = (n: number, one: string) => (known ? { count: n, countLabel: `${n} ${n === 1 ? one : `${one}s`}` } : {});
    return [
      { value: 'students' as const, label: 'Students', ...countOf(enrolled, 'student') },
      { value: 'tas' as const, label: 'TAs', ...countOf(allTas.length, 'TA') },
    ];
  }, [allStudents, allTas, loading, error]);

  // None while another class loads: the last class's students must not be invited to it.
  const bulkInviteEmails = useMemo(
    () => (loading ? [] : students.filter(isBulkInviteCandidate).map((s) => s.email)),
    [loading, students],
  );

  /** Does what was asked, reads the roster again, and gives the banner's words. A refusal is thrown. */
  const carryOut = async ({ kind, student }: Ask, changedClassId: string): Promise<string> => {
    if (kind === 'remove') {
      await api.removeStudentFromClass(changedClassId, student.id);
      await reloadRoster(changedClassId);
      return `${student.name} removed from the class.`;
    }
    if (student.rosterEntryId) await api.deleteManualRosterEntry(changedClassId, student.rosterEntryId);
    await reloadRoster(changedClassId);
    return `${student.name} removed from the roster.`;
  };

  /** The dialog's Confirm. It closes when the change is on the page; a refusal stays in it. */
  const handleConfirm = async () => {
    if (!asking || !classId) return;
    const { ask } = asking;
    // The question may have been dropped meanwhile (another class was opened), and another one asked.
    const whileAsked = (next: Asking | null) => setAsking((now) => (now?.ask === ask ? next : now));
    whileAsked({ ask, error: null });
    setActionMessage(null);
    try {
      const done = await carryOut(ask, classId);
      if (openClassId.current === classId) askDone.current = true;
      whileAsked(null);
      showClassMessage(classId, 'success', done);
    } catch (err) {
      whileAsked({ ask, error: err instanceof Error ? err.message : FAILED[ask.kind] });
    }
  };

  /** The roster is in: reads it again, and says so, unless another class has been opened since. */
  const handleUploaded = async (changedClassId: string, result: ApiRosterUploadResult) => {
    setSkipped({ classId: changedClassId, rows: result.skipped_rows });
    await reloadRoster(changedClassId);
    if (openClassId.current === changedClassId) askDone.current = true;
    showClassMessage(changedClassId, 'success', uploadedMessage(result));
  };

  // The dialog has given focus back by now. When that was to a button in a row that has gone, focus is nowhere: it goes
  // to the list's heading, or to the tab of the list that has none.
  useEffect(() => {
    if (asking || upload || !askDone.current) return;
    askDone.current = false;
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest('[inert]')) return;
    const place = tab === 'students' ? headingRef.current : document.getElementById(`${tabsId}-tab-${tab}`);
    place?.focus({ preventScroll: true });
  }, [asking, upload, tab, tabsId]);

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

  const startUnsendCountdown = useCallback((jobId: string, jobClassId: string, count: number) => {
    let secondsLeft = UNSEND_SECONDS;
    setUnsendJobs((jobs) => [...jobs, { jobId, classId: jobClassId, count, secondsLeft }]);
    unsendIntervals.current.set(jobId, setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft > 0) {
        setUnsendJobs((jobs) => jobs.map((job) => (job.jobId === jobId ? { ...job, secondsLeft } : job)));
        return;
      }
      clearUnsend(jobId);
      void reloadRoster(jobClassId);
    }, 1000));
  }, [clearUnsend, reloadRoster]);

  const handleModalSend = async ({ emails, cc, bcc, subject, body, bodyHtml }: InvitePayload) => {
    if (!selectedClass?.id) return;
    setIsSendingInvite(true);
    setModalError(null);
    try {
      const result = await api.queueInvite(selectedClass.id, emails, subject, body, bodyHtml, cc, bcc);
      setInviteModal(null);
      setActionMessage(null);
      // A message of its own, for the whole minute, whatever other actions say meanwhile.
      startUnsendCountdown(result.job_id, selectedClass.id, emails.length);
    } catch (err) {
      setModalError(inviteErrorMessage(err));
    } finally {
      setIsSendingInvite(false);
    }
  };

  const handleUnsend = async (job: UnsendJob) => {
    clearUnsend(job.jobId);
    try {
      await api.cancelInvite(job.classId, job.jobId);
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

  const handleFileSelected = (file: File) => {
    if (!classId) return;
    uploads.current += 1;
    setUpload({ id: uploads.current, classId, file });
  };

  const askFor = (ask: Ask) => setAsking({ ask, error: null });
  const handleRemove = (student: UiStudent) => askFor({ kind: 'remove', student });
  const handleDeleteManual = (student: UiStudent) => askFor({ kind: 'delete', student });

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
  const canManage = classRole === 'instructor';

  return (
    <div className="roster">
      <Tabs className="roster__tabs" ariaLabel="Roster" idBase={tabsId} tabs={tabs} value={tab} onChange={setTab} />
      <ControlBar
        tab={tab}
        search={search}
        onSearchChange={setSearch}
        filter={filter}
        onFilterChange={setFilter}
        sections={sections}
        section={openSection}
        onSectionChange={setSection}
        {...(canManage && {
          notRegisteredCount: bulkInviteEmails.length,
          onInviteAll: handleInviteAll,
          onRosterFileSelected: handleFileSelected,
          onShowTimeline: () => setTimelineOpen(true),
        })}
      />
      {canManage && (
        // Keyed by the class: another one opens with its own messages in place, and none of this one's on their way out.
        <Fragment key={selectedClass.id}>
          <Alert
            open={actionMessage !== null}
            tone={actionMessage?.type}
            className="roster__banner roster__banner--message"
            onDismiss={() => setActionMessage(null)}
          >
            {actionMessage?.text}
          </Alert>
          <FoldList
            as="div"
            items={unsendJobs}
            itemKey={(job) => job.jobId}
            renderItem={(job) => (
              <Alert tone="success" className="roster__banner roster__banner--message" onDismiss={() => clearUnsend(job.jobId)}>
                <div className="roster__banner-row">
                  <span>{`${job.count} invitation${job.count !== 1 ? 's' : ''} queued.`}</span>
                  <Button variant="outline" size="sm" onClick={() => handleUnsend(job)}>
                    Unsend ({formatCountdown(job.secondsLeft)})
                  </Button>
                </div>
              </Alert>
            )}
          />
          <SkippedRosterRows
            rows={skipped?.classId === selectedClass.id ? skipped.rows : []}
            onDismiss={() => setSkipped(null)}
            className="roster__banner"
          />
        </Fragment>
      )}
      <div className={`roster__layout${sections.length > 0 ? ' roster__layout--sections' : ''}`}>
        {/* Both lists stay mounted, so each keeps its page and its sort while the other is open. */}
        <div className="roster__main">
          <TabPanel idBase={tabsId} value="students" active={tab === 'students'} keepMounted focusable={false}>
            <RosterList
              key={selectedClass.id}
              students={filteredStudents}
              classLabel={selectedClass.name}
              loading={loading}
              error={error}
              showActions={canManage}
              showSections={sections.length > 0}
              pageResetKey={pageResetKey}
              headingRef={headingRef}
              {...(canManage && {
                onInvite: handleInvite,
                onRemove: handleRemove,
                onDeleteManual: handleDeleteManual,
                onAddStudent: () => {
                  setAddStudentError(null);
                  setAddStudentModalOpen(true);
                },
              })}
            />
          </TabPanel>
          <TabPanel idBase={tabsId} value="tas" active={tab === 'tas'} keepMounted focusable={filteredTas.length === 0}>
            <RosterList
              key={selectedClass.id}
              group="tas"
              students={filteredTas}
              noTas={allTas.length === 0}
              pageResetKey={search}
              classLabel={selectedClass.name}
              loading={loading}
              error={error}
              showActions={canManage}
              {...(canManage && {
                onInvite: handleInvite,
                onRemove: handleRemove,
                onDeleteManual: handleDeleteManual,
              })}
            />
          </TabPanel>
        </div>
        {canManage && (
          <div className="roster__sidebar">
            <PieCharts students={applySection(students, openSection)} scope={chosen?.label} />
          </div>
        )}
      </div>

      {canManage && (
        <>
          {shownAsk && (
            <ConfirmDialog
              {...askWords(shownAsk.ask)}
              open={asking !== null}
              error={shownAsk.error}
              onConfirm={handleConfirm}
              onCancel={() => setAsking(null)}
            />
          )}

          {shownUpload && (
            <RosterUploadDialog
              key={shownUpload.id}
              open={upload !== null}
              classId={shownUpload.classId}
              file={shownUpload.file}
              // Another class may have been opened since, and a file chosen for it.
              onClose={() => setUpload((now) => (now?.id === shownUpload.id ? null : now))}
              onUploaded={(result) => handleUploaded(shownUpload.classId, result)}
            />
          )}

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
        </>
      )}
    </div>
  );
};

export default Roster;
