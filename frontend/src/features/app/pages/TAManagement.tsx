import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GraduationCap, Plus, X, UserMinus, Search } from 'lucide-react';
import { useClass } from '@/lib/classContext';
import { api } from '@/lib/api';
import type { ApiClassTA, ApiProject, ApiStudent } from '@/lib/api';
import { Alert } from '@/components/Alert/Alert';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { Toggle } from '@/components/Toggle/Toggle';
import { useHeld } from '@/components/hooks/usePresence';
import { useReorder } from '@/components/hooks/useReorder';
import { useStagger } from '@/components/hooks/useStagger';
import { FadeList } from '@features/app/components/TAManagement/Fade';
import { useAfterDialog } from '@features/app/components/TAManagement/useAfterDialog';
import './TAManagement.scss';

function studentName(s: ApiStudent): string {
  const full = [s.first_name, s.last_name].filter(Boolean).join(' ').trim();
  return full || s.email || 'Unknown';
}

/** The count beside a TA's late-window switch. */
function lateWindowsCopy(n: number): string {
  if (n === 0) return 'none yet';
  if (n === 1) return '1 late window opened';
  return `${n} late windows opened`;
}

/** What each person's change is waiting for: its own answer, or the load of the lists with this number. */
type Busy = Record<string, 'saving' | number>;

const TAManagement: React.FC = () => {
  const { selectedClass } = useClass();
  const classId = selectedClass?.id ?? null;
  const [students, setStudents] = useState<ApiStudent[]>([]);
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [tas, setTas] = useState<ApiClassTA[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // Per-TA selected project in the "assign to project" dropdown.
  const [assignSelections, setAssignSelections] = useState<Record<string, string>>({});

  // `count` numbers the loads of the lists: a successful action asks for one more (a late-window
  // switch patches its card in place instead). A person stays busy until the load that shows their
  // change has landed, so nobody acts on a row that is out of date.
  const [work, setWork] = useState<{ count: number; busy: Busy }>({ count: 0, busy: {} });
  const loadCount = work.count;
  /** The load that last settled. The lists stay on screen while the next one runs. */
  const [loaded, setLoaded] = useState<{ classId: string; count: number; error: string | null; moved: string | null } | null>(null);
  const loading = classId !== null && loaded?.classId !== classId;
  const error = loading ? null : (loaded?.error ?? null);
  /** Whom the last promotion or removal moves to the other list, until a load has shown it. */
  const movedRef = useRef<string | null>(null);
  /** The number of the load that last settled, for an answer that comes between two renders. */
  const settledLoad = useRef(-1);

  const isBusy = (id: string): boolean => {
    const waitsFor = work.busy[id];
    return waitsFor === 'saving' || (waitsFor !== undefined && (loaded?.count ?? 0) < waitsFor);
  };

  // Another class, or none: drop the last one's lists.
  const [prevClassId, setPrevClassId] = useState(classId);
  if (prevClassId !== classId) {
    setPrevClassId(classId);
    setActionError(null);
    setStudents([]);
    setProjects([]);
    setTas([]);
    // Coming back to the class starts as a first load too.
    setLoaded(null);
  }

  useEffect(() => {
    if (!classId) return;
    let cancelled = false;
    Promise.all([
      api.getClassStudents(classId),
      api.getClassProjects(classId),
      api.getClassTAs(classId),
    ])
      .then(([studentsRes, projectsRes, tasRes]) => {
        if (cancelled) return;
        setStudents(studentsRes.students ?? []);
        setProjects(projectsRes.projects ?? []);
        setTas(tasRes.tas ?? []);
        const moved = movedRef.current;
        movedRef.current = null;
        settledLoad.current = loadCount;
        setLoaded({ classId, count: loadCount, error: null, moved });
      })
      .catch((err) => {
        if (cancelled) return;
        settledLoad.current = loadCount;
        setLoaded({
          classId,
          count: loadCount,
          error: err instanceof Error ? err.message : 'Failed to load TA data',
          moved: null,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [classId, loadCount]);

  const taIds = useMemo(() => new Set(tas.map((t) => t.id)), [tas]);

  // Registered students who are not already TAs, matching the search query. The account role is
  // not checked: someone who teaches another class may TA this one (and the class's own
  // instructor is never in its enrollment list).
  const eligibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => !taIds.has(s.id))
      .filter((s) => {
        if (!q) return true;
        return (
          studentName(s).toLowerCase().includes(q) ||
          (s.email ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => studentName(a).localeCompare(studentName(b)));
  }, [students, taIds, search]);

  const listsRef = useRef<HTMLDivElement>(null);
  const tasRef = useRef<HTMLUListElement>(null);
  const studentsRef = useRef<HTMLUListElement>(null);
  const shownClassId = loaded?.classId;
  useStagger(tasRef, !loading, { arrivalKey: shownClassId });
  useStagger(studentsRef, !loading, { arrivalKey: shownClassId });
  // One root for both lists: a person goes from their row in one to their place in the other.
  useReorder(listsRef, {
    order: `${tas.map((ta) => ta.id).join()}|${eligibleStudents.map((s) => s.id).join()}`,
    moved: loaded?.moved,
    resetKey: `${shownClassId ?? ''}|${search}`,
  });

  // The button pressed went with the old row: the keyboard goes on from the new one.
  const movedId = loaded?.moved;
  useEffect(() => {
    if (!movedId || document.activeElement !== document.body) return;
    const rows = Array.from(listsRef.current?.querySelectorAll<HTMLElement>('[data-reorder-id]') ?? []);
    rows.find((row) => row.dataset.reorderId === movedId)?.querySelector('button')?.focus({ preventScroll: true });
  }, [movedId]);

  const startWork = (id: string) => {
    setWork((now) => ({ ...now, busy: { ...now.busy, [id]: 'saving' } }));
    setActionError(null);
  };
  /**
   * The change has been answered. With `reload`, the lists are read again, and the person waits for them. So they are
   * when a load is under way: it may have read this person before the change.
   */
  const endWork = (id: string, reload: boolean) => {
    const settled = settledLoad.current;
    setWork(({ count, busy }) => {
      if (reload || settled < count) return { count: count + 1, busy: { ...busy, [id]: count + 1 } };
      return { count, busy: Object.fromEntries(Object.entries(busy).filter(([other]) => other !== id)) };
    });
  };

  const runAction = async (
    id: string,
    fn: () => Promise<unknown>,
    { reload = true }: { reload?: boolean } = {},
  ) => {
    if (!selectedClass?.id) return;
    startWork(id);
    try {
      await fn();
      endWork(id, reload);
    } catch (err) {
      endWork(id, false);
      setActionError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handlePromote = (student: ApiStudent) =>
    runAction(student.id, async () => {
      await api.promoteToTA(selectedClass!.id, student.id);
      movedRef.current = student.id;
    });

  /** The TA the dialog asks about. */
  const [removing, setRemoving] = useState<ApiClassTA | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const removed = useHeld(removing);
  const { sheetRef, after } = useAfterDialog(removing !== null);

  const handleRemove = async () => {
    if (!removing || !classId) return;
    const { id } = removing;
    setRemoveError(null);
    startWork(id);
    try {
      await api.demoteTA(classId, id);
      // Under the dialog the row would move unseen.
      after(() => {
        movedRef.current = id;
        endWork(id, true);
      });
      setRemoving(null);
    } catch (err) {
      endWork(id, false);
      setRemoveError(err instanceof Error ? err.message : 'Could not remove the TA');
    }
  };

  const handleAssign = (ta: ApiClassTA) => {
    const projectId = assignSelections[ta.id];
    if (!projectId) return;
    void runAction(ta.id, async () => {
      // One operational TA per team (projects.assigned_ta_id) — assigning here
      // makes this TA the team's meeting + TSR-review TA.
      await api.assignProjectTA(projectId, ta.id);
      setAssignSelections((prev) => ({ ...prev, [ta.id]: '' }));
    });
  };

  const handleUnassign = (ta: ApiClassTA, projectId: string) =>
    runAction(ta.id, () => api.assignProjectTA(projectId, null));

  // A flip changes only the permission (the count is of windows opened), so the card is patched
  // in place rather than reloaded.
  const handleLateWindowPermission = (ta: ApiClassTA, next: boolean) => {
    void runAction(
      ta.id,
      async () => {
        const res = await api.setTALateWindowPermission(selectedClass!.id, ta.id, next);
        setTas((prev) =>
          prev.map((t) => (t.id === ta.id ? { ...t, can_extend_deadlines: res.can_extend_deadlines } : t)),
        );
      },
      { reload: false },
    );
  };

  if (!selectedClass) {
    return (
      <div className="ta-management">
        <div className="ta-management__empty">
          <h2>No Class Selected</h2>
          <p>Please select a class from the sidebar to manage TAs.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ta-management">
      <header className="ta-management__intro">
        <h2>Teaching Assistants</h2>
        <p>
          Promote enrolled students to TAs and assign them to the projects they
          oversee. TAs can review the TSRs of their assigned projects and never
          count as project members. You can also let a TA open late windows
          for this class's TSR assignments.
        </p>
      </header>

      <Alert open={error !== null || actionError !== null} tone="error" className="ta-management__error">
        {error ?? actionError}
      </Alert>

      <div className="ta-management__layout" ref={listsRef}>
        {/* Current TAs */}
        <section className="ta-management__panel">
          <div className="ta-management__panel-header">
            <h3>
              <GraduationCap size={18} /> Current TAs
              <span className="ta-management__count">{tas.length}</span>
            </h3>
          </div>

          {loading ? (
            <ul className="ta-management__list" aria-busy="true">
              {Array.from({ length: 3 }).map((_, i) => (
                <li key={i} className="ta-card">
                  <div className="ta-card__top">
                    <div className="ta-card__identity">
                      <Skeleton width={120} height={13} />
                      <Skeleton width={150} height={11} style={{ marginTop: 4 }} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : tas.length === 0 ? (
            <p className="ta-management__hint">
              No TAs yet. Promote a student from the list on the right.
            </p>
          ) : (
            <ul className="ta-management__list" ref={tasRef}>
              {tas.map((ta) => (
                <li key={ta.id} className="ta-card" data-reorder-id={ta.id}>
                  <div className="ta-card__top">
                    <div className="ta-card__identity">
                      <span className="ta-card__name" id={`ta-${ta.id}-name`}>{ta.name}</span>
                      {ta.email && <span className="ta-card__email">{ta.email}</span>}
                    </div>
                    <button
                      type="button"
                      className="ta-card__demote"
                      onClick={() => { setRemoveError(null); setRemoving(ta); }}
                      disabled={isBusy(ta.id)}
                    >
                      <UserMinus size={15} /> Remove TA
                    </button>
                  </div>

                  <div className="ta-card__late-window">
                    <Toggle
                      label="Can open late windows"
                      aria-labelledby={`ta-${ta.id}-name`}
                      aria-describedby={`ta-${ta.id}-late-count`}
                      checked={ta.can_extend_deadlines}
                      disabled={isBusy(ta.id)}
                      onChange={(e) => handleLateWindowPermission(ta, e.target.checked)}
                    />
                    <span className="ta-card__late-count" id={`ta-${ta.id}-late-count`}>
                      {lateWindowsCopy(ta.late_windows_opened)}
                    </span>
                  </div>

                  <div className="ta-card__projects">
                    <FadeList
                      items={ta.projects}
                      itemKey={(p) => p.id}
                      empty={<span className="ta-card__no-projects">No assigned projects</span>}
                      renderItem={(p) => (
                        <span className="ta-chip">
                          {p.name ?? 'Project'}
                          <button
                            type="button"
                            aria-label={`Unassign from ${p.name ?? 'project'}`}
                            onClick={() => handleUnassign(ta, p.id)}
                            disabled={isBusy(ta.id)}
                          >
                            <X size={13} />
                          </button>
                        </span>
                      )}
                    />
                  </div>

                  <div className="ta-card__assign">
                    <select
                      value={assignSelections[ta.id] ?? ''}
                      onChange={(e) =>
                        setAssignSelections((prev) => ({ ...prev, [ta.id]: e.target.value }))
                      }
                      disabled={isBusy(ta.id) || projects.length === 0}
                    >
                      <option value="">Assign to project…</option>
                      {projects
                        .filter((p) => !ta.projects.some((ap) => ap.id === p.id))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="ta-card__assign-btn"
                      onClick={() => handleAssign(ta)}
                      disabled={isBusy(ta.id) || !assignSelections[ta.id]}
                    >
                      <Plus size={15} /> Assign
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Eligible students */}
        <section className="ta-management__panel">
          <div className="ta-management__panel-header">
            <h3>Students</h3>
            <div className="ta-management__search">
              <Search size={15} />
              <input
                type="text"
                placeholder="Search students"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <ul className="ta-management__list" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => (
                <li key={i} className="student-row">
                  <div className="student-row__identity">
                    <Skeleton width={120} height={13} />
                    <Skeleton width={150} height={11} style={{ marginTop: 4 }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : eligibleStudents.length === 0 ? (
            <p className="ta-management__hint">No eligible students found.</p>
          ) : (
            <ul className="ta-management__list" ref={studentsRef}>
              {eligibleStudents.map((s) => (
                <li key={s.id} className="student-row" data-reorder-id={s.id}>
                  <div className="student-row__identity">
                    <span className="student-row__name">{studentName(s)}</span>
                    {s.email && <span className="student-row__email">{s.email}</span>}
                  </div>
                  <button
                    type="button"
                    className="student-row__promote"
                    onClick={() => handlePromote(s)}
                    disabled={isBusy(s.id)}
                  >
                    <GraduationCap size={15} /> Make TA
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={removing !== null}
        destructive
        title={`Remove ${removed?.name ?? ''} as a TA?`}
        message="Their teams are left without a meeting TA, and their final review sign-ups and office hours in this class are removed."
        confirmLabel="Remove"
        busyLabel="Removing…"
        onConfirm={handleRemove}
        onCancel={() => setRemoving(null)}
        error={removeError}
        ref={sheetRef}
      />
    </div>
  );
};

export default TAManagement;
