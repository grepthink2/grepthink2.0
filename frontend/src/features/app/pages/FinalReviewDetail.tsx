import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ArrowLeft, CalendarCheck, Check, ClipboardList, Video } from 'lucide-react';
import {
  api,
  type ApiFinalReviewDetail,
  type FinalReviewScoreEntry,
  type FinalReviewScoreRole,
} from '@/lib/api';
import { getInitials } from '@features/app/utils/memberUtils';
import {
  FINAL_REVIEW_SECTIONS,
  FINAL_REVIEW_TEMPLATE_VERSION,
  MEMBER_CONTRIBUTIONS_KEY,
  formatReviewDay,
  formatReviewTime,
} from './finalReviewTemplate';
import { EarlierNotes } from '@features/forms/components/review/EarlierNotes';
import { FIX_FIRST, useReviewForm } from '@features/forms/hooks/useReviewForm';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { Fold } from '@/components/Fold/Fold';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { DrawnCheck, SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { settled } from '@/components/hooks/motion';
import { useHeld, usePresence } from '@/components/hooks/usePresence';
import { Fade } from '../components/TAManagement/Fade';
import '../components/TAManagement/TAManagement.scss';
import './FinalReviews.scss';
import './FinalReviewDetail.scss';

// The class's own review form, for a class that has published one.
const ReviewForm = lazy(() => import('@features/forms/components/review/ReviewForm'));

/** Per-student draft of one scorer role's inputs (strings while typing). */
type HomeDraft = { product: string; team: string; scrum: string; notes: string };
type OverallDraft = { overall: string; notes: string };
/** Every scorer role's drafts, by student. */
type ScoreDrafts = {
  home: Record<string, HomeDraft>;
  review: Record<string, OverallDraft>;
  instructor: Record<string, OverallDraft>;
};

/** One "Set all" column — the header input applies once, on demand. */
type SetAllColumn = 'home-product' | 'home-team' | 'home-scrum' | 'review' | 'instructor';

const COLUMN_LABELS: Record<SetAllColumn, string> = {
  'home-product': 'Product',
  'home-team': 'Team',
  'home-scrum': 'Scrum',
  review: 'Review overall',
  instructor: 'Instructor overall',
};

/** Honest copy for a note-blocked row on a role OTHER than the viewer's own
 * noteRole (e.g. an instructor blocked from clearing a Meeting TA's row over
 * the Meeting TA's own note) — that note isn't rendered as an editable input
 * for this viewer at all, so "remove or save the note first" would point at
 * a control that doesn't exist for them. Says what's blocking it instead. */
const OTHER_ROLE_NOTE_BLOCK_MESSAGE: Record<FinalReviewScoreRole, string> = {
  home: "A Meeting TA note exists on this row — its scores can't be cleared from here.",
  review: "A Review TA note exists on this row — its scores can't be cleared from here.",
  instructor: "An instructor note exists on this row — its scores can't be cleared from here.",
};

const SCORE_ROLES = ['home', 'review', 'instructor'] as const;

/** What each score column is called where its heading is not on screen: on a phone, over the score itself. */
const SCORE_LABELS = { product: 'Product', team: 'Team', scrum: 'Scrum', review: 'Review TA', instructor: 'Instructor' } as const;

const num = (v: number | null | undefined): string => (v == null ? '' : String(v));

/** '' → null; else a valid 1.0–5.0 number rounded to 0.1, or NaN when invalid. */
const parseScore = (raw: string): number | null => {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 1 || n > 5) return Number.NaN;
  return Math.round(n * 10) / 10;
};

/** The drafts of a review nobody has typed in yet. */
const scoreDraftsOf = (d: ApiFinalReviewDetail): ScoreDrafts => {
  const drafts: ScoreDrafts = { home: {}, review: {}, instructor: {} };
  for (const { user_id: sid } of d.members) {
    const row = (role: FinalReviewScoreRole) => d.scores.find((s) => s.role === role && s.student_id === sid);
    const h = row('home');
    drafts.home[sid] = { product: num(h?.product), team: num(h?.team), scrum: num(h?.scrum), notes: h?.notes ?? '' };
    for (const role of ['review', 'instructor'] as const) {
      drafts[role][sid] = { overall: num(row(role)?.overall), notes: row(role)?.notes ?? '' };
    }
  }
  return drafts;
};

/** Whether two drafts of a field would be saved the same ("3.0" is 3). */
const sameField = (field: string, a: string, b: string): boolean =>
  field === 'notes' ? a.trim() === b.trim() : parseScore(a) === parseScore(b);

const sameRow = (a: Record<string, string>, b: Record<string, string>): boolean =>
  Object.keys(a).every((field) => sameField(field, a[field], b[field]));

/** One role's fresh rows, with each field this person changed since the page loaded as they typed it. */
const mergeRows = <T extends Record<string, string>>(
  fresh: Record<string, T>, loaded: Record<string, T>, typed: Record<string, T>,
): Record<string, T> =>
  Object.fromEntries(Object.entries(fresh).map(([sid, row]) => {
    const merged: Record<string, string> = { ...row };
    for (const [field, text] of Object.entries(typed[sid] ?? {})) {
      if (!sameField(field, text, loaded[sid][field])) merged[field] = text;
    }
    return [sid, merged as T];
  }));

/** The review with one role's saved entries in place; a cleared entry's row is gone, as on the server. */
const withSavedEntries = (
  d: ApiFinalReviewDetail, role: FinalReviewScoreRole, entries: FinalReviewScoreEntry[],
): ApiFinalReviewDetail => {
  const sent = new Set(entries.map((e) => e.student_id));
  const rows = entries
    .map(({ student_id, product = null, team = null, scrum = null, overall = null, notes = null }) =>
      ({ student_id, role, product, team, scrum, overall, notes }))
    .filter((row) => row.product != null || row.overall != null);
  return { ...d, scores: [...d.scores.filter((s) => s.role !== role || !sent.has(s.student_id)), ...rows] };
};

const Avatar: React.FC<{ name: string; email?: string | null }> = ({ name, email }) => (
  <span className="fr-avatar" aria-hidden="true">{getInitials(name || '', email || '')}</span>
);

const ScoreInput: React.FC<{
  value: string;
  onChange: (v: string) => void;
  label: string;
  disabled?: boolean;
  /** Marks the cell aria-invalid (a partial Meeting TA row's empty fields). */
  invalid?: boolean;
  /** Enter commits, mirroring the adjacent "Apply"/confirm button. */
  onEnter?: () => void;
}> = ({ value, onChange, label, disabled, invalid, onEnter }) => {
  const handleKeyDown = onEnter
    ? (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onEnter();
        }
      }
    : undefined;
  return (
    <input
      type="number"
      className="frd__score-input"
      min={1}
      max={5}
      step={0.1}
      inputMode="decimal"
      placeholder="–"
      aria-label={label}
      aria-invalid={invalid ? 'true' : undefined}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
    />
  );
};

/** The save bar: up from the bottom edge, and back down to it with what it last said. */
const SaveBar: React.FC<{ open: boolean; children: ReactNode }> = ({ open, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(open, ref);
  const held = useHeld(open ? children : null);
  if (!mounted) return null;
  return (
    <div ref={ref} className={`frd__savebar ${leaving ? 'frd__savebar--leaving' : ''}`}>{open ? children : held}</div>
  );
};

/** The worksheet's place on the page while it, or the class's review form, loads. */
const NotesLines: React.FC = () => (
  <div className="frd-skeleton__card" aria-busy="true">
    <Skeleton width={150} height={17} radius={4} />
    {Array.from({ length: 3 }).map((_, i) => (
      <Skeleton key={i} height={60} radius={8} />
    ))}
  </div>
);

/**
 * Page-shaped loading placeholder: a heading-bar block, then two card stubs —
 * a table-ish scores block (row-shaped bars) and a worksheet block (labeled
 * section bars) — so the page doesn't jump once the real workspace arrives.
 */
const FinalReviewDetailSkeleton: React.FC = () => (
  <div className="ta-page final-reviews frd">
    <div className="frd-skeleton" aria-busy="true">
      <Skeleton width={220} height={24} radius={6} />
      <Skeleton width={280} height={14} radius={4} />
      <div className="frd-skeleton__card">
        <Skeleton width={100} height={17} radius={4} />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} height={34} radius={8} />
        ))}
      </div>
      <NotesLines />
    </div>
  </div>
);

const FinalReviewDetail: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<ApiFinalReviewDetail | null>(null);
  /** The project whose detail request last settled, and its error. */
  const [loaded, setLoaded] = useState<{ projectId: string; error: string | null } | null>(null);
  const loading = !!projectId && loaded?.projectId !== projectId;
  const error = loading ? null : (loaded?.error ?? null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** Confirmation text shown in the savebar once nothing is dirty anymore. */
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [homeDraft, setHomeDraft] = useState<Record<string, HomeDraft>>({});
  const [reviewDraft, setReviewDraft] = useState<Record<string, OverallDraft>>({});
  const [instrDraft, setInstrDraft] = useState<Record<string, OverallDraft>>({});
  const [scoresDirty, setScoresDirty] = useState(false);

  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [memberDraft, setMemberDraft] = useState<Record<string, string>>({});
  const [worksheetDirty, setNotesDirty] = useState(false);

  /** The class's review form, which stands in the worksheet's place once one is published. */
  const reviewForm = useReviewForm(projectId);
  const hasForm = reviewForm.status === 'ready';
  const notesDirty = hasForm ? reviewForm.dirty : worksheetDirty;

  /** Drafts for the "Set all" header inputs — draft-only. Typing here never
   * touches a student's row; only that column's "Apply" button does. */
  const [setAllDraft, setSetAllDraft] = useState<Record<string, string>>({});
  /** The column just batch-applied, if any — drives the one-shot "Undo" in
   * the savebar. Cleared by undoing, or by the next direct edit anywhere in
   * that column (see setHomeField/setOverallField). */
  const [undoColumn, setUndoColumn] = useState<SetAllColumn | null>(null);
  /** Per-column snapshot of every student's value immediately before the
   * apply that undo restores. A ref: it backs a one-shot action, not
   * something any render reads directly. */
  const columnUndoRef = useRef<Partial<Record<SetAllColumn, Record<string, string>>>>({});

  /** Puts score drafts on the page. An older "Set all" can't be undone over them: its snapshot is of
   * the scores before. */
  const showScoreDrafts = useCallback((drafts: ScoreDrafts) => {
    setHomeDraft(drafts.home);
    setReviewDraft(drafts.review);
    setInstrDraft(drafts.instructor);
    setUndoColumn(null);
    columnUndoRef.current = {};
  }, []);

  /** Reseeds ONLY the score-side drafts from fresh server data. Split out
   * from seedDrafts so a partial save-all failure can refresh whichever
   * half actually landed without touching the other half's still-unsaved
   * draft/dirty flag (see handleSaveAll). */
  const seedScoreDrafts = useCallback((d: ApiFinalReviewDetail) => {
    showScoreDrafts(scoreDraftsOf(d));
    setScoresDirty(false);
    setSetAllDraft({});
  }, [showScoreDrafts]);

  /** Reseeds ONLY the notes-side drafts from fresh server data (see
   * seedScoreDrafts above). */
  const seedNoteDrafts = useCallback((d: ApiFinalReviewDetail) => {
    const content = (d.notes?.content ?? {}) as Record<string, unknown>;
    const fields: Record<string, string> = {};
    for (const section of FINAL_REVIEW_SECTIONS) {
      for (const f of section.fields) {
        fields[f.key] = typeof content[f.key] === 'string' ? (content[f.key] as string) : '';
      }
    }
    const contributions = (content[MEMBER_CONTRIBUTIONS_KEY] ?? {}) as Record<string, unknown>;
    const members: Record<string, string> = {};
    for (const m of d.members) {
      members[m.user_id] =
        typeof contributions[m.user_id] === 'string' ? (contributions[m.user_id] as string) : '';
    }
    setNotesDraft(fields);
    setMemberDraft(members);
    setNotesDirty(false);
  }, []);

  const seedDrafts = useCallback((d: ApiFinalReviewDetail) => {
    seedScoreDrafts(d);
    seedNoteDrafts(d);
  }, [seedScoreDrafts, seedNoteDrafts]);

  const applyDetail = useCallback((d: ApiFinalReviewDetail) => {
    setDetail(d);
    seedDrafts(d);
  }, [seedDrafts]);

  /** Refetches after a save; the page stays on screen while it runs. */
  const loadDetail = useCallback(async () => {
    if (!projectId) return;
    applyDetail(await api.getFinalReviewDetail(projectId));
  }, [projectId, applyDetail]);

  /** Puts a fresh read of the scores on the page, under the ones this person has typed. The worksheet
   * stays as it was loaded, which is what its own save compares with. */
  const mergeScores = (fresh: ApiFinalReviewDetail, loaded: ApiFinalReviewDetail): ScoreDrafts => {
    const [now, before] = [scoreDraftsOf(fresh), scoreDraftsOf(loaded)];
    const drafts: ScoreDrafts = {
      home: mergeRows(now.home, before.home, homeDraft),
      review: mergeRows(now.review, before.review, reviewDraft),
      instructor: mergeRows(now.instructor, before.instructor, instrDraft),
    };
    setDetail((prev) => ({ ...fresh, notes: prev?.notes ?? null }));
    showScoreDrafts(drafts);
    return drafts;
  };

  /** Refetches after a save of the notes alone, keeping the scores being typed. */
  const loadNotes = async () => {
    if (!detail || !projectId) return;
    const d = await api.getFinalReviewDetail(projectId);
    mergeScores(d, detail);
    setDetail(d);
    seedNoteDrafts(d);
  };

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    api.getFinalReviewDetail(projectId)
      .then((d) => {
        if (cancelled) return;
        applyDetail(d);
        setLoaded({ projectId, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        setLoaded({
          projectId,
          error: err instanceof Error ? err.message : 'Failed to load the review',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, applyDetail]);

  /** The save bar's message, whose check draws as it says "saved". */
  const messageRef = useRef<HTMLSpanElement>(null);
  // The confirmation stays ~2.5s, counted from when its check has drawn. A new one, a change to the
  // page or unmounting starts over.
  useEffect(() => {
    if (!savedFlash) return;
    let current = true;
    let timer: number | undefined;
    const check = messageRef.current?.querySelector('.gt-drawn-check path');
    void (check ? settled(check) : Promise.resolve()).then(() => {
      if (current) timer = window.setTimeout(() => setSavedFlash(null), 2500);
    });
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [savedFlash]);

  const viewerRole = detail?.viewer_role ?? 'ta';
  const canEditHome = viewerRole === 'home' || viewerRole === 'instructor';
  const canEditReview = viewerRole === 'review' || viewerRole === 'instructor';
  const canEditInstructor = viewerRole === 'instructor';
  // An instructor may have typed as another role than the one now picked, which may have nothing to answer.
  const canEditNotes = hasForm
    ? reviewForm.canAnswer || reviewForm.dirty
    : viewerRole === 'review' || viewerRole === 'instructor';
  const noteRole: FinalReviewScoreRole | null =
    viewerRole === 'instructor' ? 'instructor' : viewerRole === 'home' ? 'home' : viewerRole === 'review' ? 'review' : null;

  const touchScores = () => { setScoresDirty(true); setSavedFlash(null); };
  const touchNotes = () => { setNotesDirty(true); setSavedFlash(null); };

  const setHomeField = (sid: string, field: keyof HomeDraft, value: string) => {
    setHomeDraft((prev) => ({ ...prev, [sid]: { ...prev[sid], [field]: value } }));
    // A direct edit anywhere in a "Set all" column invalidates its one-shot undo.
    if (field !== 'notes' && undoColumn === `home-${field}`) setUndoColumn(null);
    touchScores();
  };
  const setOverallField = (
    role: 'review' | 'instructor', sid: string, field: keyof OverallDraft, value: string,
  ) => {
    const setter = role === 'review' ? setReviewDraft : setInstrDraft;
    setter((prev) => ({ ...prev, [sid]: { ...prev[sid], [field]: value } }));
    if (field === 'overall' && undoColumn === role) setUndoColumn(null);
    touchScores();
  };

  /** "Apply to column" — the only way a "Set all" draft reaches every
   * student's row. Snapshots the pre-apply values first so undo can restore
   * them. A no-op on an empty draft — guarded here (rather than at each
   * call site) so both the ✓ button's `disabled` and the header input's
   * Enter key stay in lockstep with the same rule automatically. */
  const applyColumn = (col: SetAllColumn) => {
    if (!detail) return;
    const value = setAllDraft[col] ?? '';
    if (!value.trim()) return;
    const snapshot: Record<string, string> = {};

    if (col === 'review' || col === 'instructor') {
      const source = col === 'review' ? reviewDraft : instrDraft;
      const setter = col === 'review' ? setReviewDraft : setInstrDraft;
      detail.members.forEach((m) => { snapshot[m.user_id] = source[m.user_id]?.overall ?? ''; });
      setter((prev) => {
        const next = { ...prev };
        detail.members.forEach((m) => { next[m.user_id] = { ...next[m.user_id], overall: value }; });
        return next;
      });
    } else {
      const field = col === 'home-product' ? 'product' : col === 'home-team' ? 'team' : 'scrum';
      detail.members.forEach((m) => { snapshot[m.user_id] = homeDraft[m.user_id]?.[field] ?? ''; });
      setHomeDraft((prev) => {
        const next = { ...prev };
        detail.members.forEach((m) => { next[m.user_id] = { ...next[m.user_id], [field]: value }; });
        return next;
      });
    }

    columnUndoRef.current[col] = snapshot;
    setUndoColumn(col);
    touchScores();
  };

  /** One-shot undo for the last "Apply to column" — restores the snapshot
   * taken just before it, then clears itself. */
  const undoColumnApply = () => {
    if (!undoColumn) return;
    const snapshot = columnUndoRef.current[undoColumn];
    if (snapshot) {
      if (undoColumn === 'review' || undoColumn === 'instructor') {
        const setter = undoColumn === 'review' ? setReviewDraft : setInstrDraft;
        setter((prev) => {
          const next = { ...prev };
          Object.entries(snapshot).forEach(([sid, v]) => { next[sid] = { ...next[sid], overall: v }; });
          return next;
        });
      } else {
        const field = undoColumn === 'home-product' ? 'product' : undoColumn === 'home-team' ? 'team' : 'scrum';
        setHomeDraft((prev) => {
          const next = { ...prev };
          Object.entries(snapshot).forEach(([sid, v]) => { next[sid] = { ...next[sid], [field]: v }; });
          return next;
        });
      }
    }
    delete columnUndoRef.current[undoColumn];
    setUndoColumn(null);
    touchScores();
  };

  const teamAverage = (values: (number | null | undefined)[]): string => {
    const nums = values.filter((v): v is number => typeof v === 'number');
    if (!nums.length) return '–';
    return (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1);
  };

  const savedRow = (role: FinalReviewScoreRole, sid: string, d = detail) =>
    d?.scores.find((s) => s.role === role && s.student_id === sid);

  /** What holds a scores save back: read from a review and its drafts, so that a save can check the
   * scores it has just merged as well as the ones on screen. */
  const checkScores = (d: ApiFinalReviewDetail, drafts: ScoreDrafts) => {
    // The Meeting TA triple is all-or-nothing: a row with 1–2 of product/team/scrum filled marks its
    // empty cells invalid at once.
    const homeIncompleteMembers = new Set(
      canEditHome
        ? d.members
            .filter(({ user_id: sid }) => {
              const h = drafts.home[sid];
              const filled = [h.product, h.team, h.scrum].filter((v) => v.trim() !== '').length;
              return filled > 0 && filled < 3;
            })
            .map((m) => m.user_id)
        : [],
    );

    const blank = (role: FinalReviewScoreRole, sid: string) =>
      Object.entries(drafts[role][sid]).every(([field, v]) => field === 'notes' || !v.trim());
    const hasNote = (role: FinalReviewScoreRole, sid: string) => drafts[role][sid].notes.trim() !== '';

    // Clearing deletes the WHOLE backend row, its note included (see save_final_review_scores), so
    // blanking a saved row that has a note is blocked instead of sent. Per editable role: an
    // instructor can trigger this on the TAs' rows too, not only on their own noteRole.
    const noteBlockedRoles = (sid: string): FinalReviewScoreRole[] =>
      (['home', 'review', 'instructor'] as const).filter((role) => {
        if (role === 'home' && !canEditHome) return false;
        if (role === 'review' && !canEditReview) return false;
        if (role === 'instructor' && !canEditInstructor) return false;
        return !!savedRow(role, sid, d) && blank(role, sid) && hasNote(role, sid);
      });
    const noteBlockedCount = d.members.filter((m) => noteBlockedRoles(m.user_id).length > 0).length;

    // The API keeps a note only beside a score, so a note alone holds the save back instead of being
    // dropped by it. A saved score that was blanked is noteBlockedRoles' case.
    const noteOnly = (sid: string) =>
      !!noteRole && !savedRow(noteRole, sid, d) && blank(noteRole, sid) && hasNote(noteRole, sid);
    const noteOnlyCount = d.members.filter((m) => noteOnly(m.user_id)).length;

    const blockReasons: string[] = [];
    const incompleteHomeCount = homeIncompleteMembers.size;
    if (incompleteHomeCount > 0) {
      blockReasons.push(`${incompleteHomeCount} ${incompleteHomeCount === 1 ? 'student' : 'students'} incomplete`);
    }
    if (noteBlockedCount > 0) {
      blockReasons.push(`${noteBlockedCount} ${noteBlockedCount === 1 ? 'student' : 'students'} blocked by a note`);
    }
    if (noteOnlyCount > 0) {
      blockReasons.push(`${noteOnlyCount} ${noteOnlyCount === 1 ? 'student has' : 'students have'} a note but no score`);
    }
    return { homeIncompleteMembers, noteBlockedRoles, noteOnly, blockReasons };
  };

  /** Reads the review again, puts what this person typed over it, and builds the per-role upserts from
   * the result, so a row goes out with a colleague's newer scores and note in it. A row equal to the
   * saved one is left out; a blanked one goes as explicit nulls, which delete it. Returns null when
   * nothing may be sent: a score is out of range (sets actionError), or the save bar has a reason.
   * A colleague's save between the read and ours is still lost; only the API could close that gap. */
  const buildScoreJobs = async (): Promise<{ role: FinalReviewScoreRole; entries: FinalReviewScoreEntry[] }[] | null> => {
    if (!detail || !projectId) return null;
    const fresh = await api.getFinalReviewDetail(projectId);
    const drafts = mergeScores(fresh, detail);
    if (checkScores(fresh, drafts).blockReasons.length) return null;

    const saved = scoreDraftsOf(fresh);
    const jobs: { role: FinalReviewScoreRole; entries: FinalReviewScoreEntry[] }[] = [];

    if (canEditHome) {
      const entries: FinalReviewScoreEntry[] = [];
      for (const { user_id: sid, name } of fresh.members) {
        const d = drafts.home[sid];
        if (sameRow(d, saved.home[sid])) continue;
        const [product, team, scrum] = [d.product, d.team, d.scrum].map(parseScore);
        if ([product, team, scrum].some((v) => Number.isNaN(v))) {
          setActionError(`Scores for ${name ?? 'a student'} must be between 1.0 and 5.0.`);
          return null;
        }
        entries.push({ student_id: sid, product, team, scrum, notes: d.notes.trim() || null });
      }
      if (entries.length) jobs.push({ role: 'home', entries });
    }

    for (const role of ['review', 'instructor'] as const) {
      if (role === 'review' ? !canEditReview : !canEditInstructor) continue;
      const entries: FinalReviewScoreEntry[] = [];
      for (const { user_id: sid, name } of fresh.members) {
        const d = drafts[role][sid];
        if (sameRow(d, saved[role][sid])) continue;
        const overall = parseScore(d.overall);
        if (Number.isNaN(overall)) {
          setActionError(`Overall for ${name ?? 'a student'} must be between 1.0 and 5.0.`);
          return null;
        }
        entries.push({ student_id: sid, overall, notes: d.notes.trim() || null });
      }
      if (entries.length) jobs.push({ role, entries });
    }

    return jobs;
  };

  const runScoreJobs = async (jobs: { role: FinalReviewScoreRole; entries: FinalReviewScoreEntry[] }[]) => {
    for (const job of jobs) {
      await api.saveFinalReviewScores(projectId!, job.role, job.entries);
      // A later step can fail, and the next save compares with what the server has.
      setDetail((prev) => prev && withSavedEntries(prev, job.role, job.entries));
    }
  };

  /** The worksheet as saved now, with only this person's changes on top: a text that differs from the
   * one the page loaded. An emptied one is removed; the rest, keys unknown here included, stays. */
  const buildNotesContent = (current: Record<string, unknown>): Record<string, unknown> => {
    const merge = (
      into: Record<string, unknown>, loaded: Record<string, unknown>, drafts: Record<string, string>,
    ) => {
      for (const [key, draft] of Object.entries(drafts)) {
        const text = draft.trim();
        const before = loaded[key];
        if (text === (typeof before === 'string' ? before.trim() : '')) continue;
        if (text) into[key] = text; else delete into[key];
      }
      return into;
    };
    const contributionsOf = (content: Record<string, unknown>) =>
      (content[MEMBER_CONTRIBUTIONS_KEY] ?? {}) as Record<string, unknown>;

    const loaded = detail?.notes?.content ?? {};
    const content = merge({ ...current }, loaded, notesDraft);
    const contributions = merge({ ...contributionsOf(current) }, contributionsOf(loaded), memberDraft);
    if (Object.keys(contributions).length) content[MEMBER_CONTRIBUTIONS_KEY] = contributions;
    else delete content[MEMBER_CONTRIBUTIONS_KEY];
    return content;
  };

  /** Sends the worksheet, which the API replaces whole, over a fresh read of it. Someone else's save
   * between the read and ours is still lost; only the API could close that gap. */
  const saveWorksheet = async () => {
    if (!detail || !projectId) return;
    const current = await api.getFinalReviewDetail(projectId);
    const { notes } = await api.saveFinalReviewNotes(
      projectId, buildNotesContent(current.notes?.content ?? {}), FINAL_REVIEW_TEMPLATE_VERSION,
    );
    // Reading it back can fail, and the next save compares with what the server has.
    setDetail((prev) => prev && { ...prev, notes });
    seedNoteDrafts({ ...detail, notes });
  };

  const saveNotes = hasForm ? reviewForm.save : saveWorksheet;
  const notesSaved = hasForm ? 'Answers saved' : 'Notes saved';

  const handleSaveScores = async () => {
    if (!detail || !projectId) return;
    setActionError(null);
    setSaving(true);
    try {
      const jobs = await buildScoreJobs();
      if (jobs === null) return;
      if (!jobs.length) {
        setActionError('Nothing to save yet — no score has changed.');
        return;
      }
      await runScoreJobs(jobs);
      await loadDetail();
      setSavedFlash('Scores saved');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save scores');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!detail || !projectId) return;
    setActionError(null);
    setSaving(true);
    try {
      await saveNotes();
      // The form holds what it has just saved.
      if (!hasForm) await loadNotes();
      setSavedFlash(notesSaved);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save notes');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAll = async () => {
    if (!detail || !projectId) return;
    setActionError(null);
    setSaving(true);
    // Tracks which half actually reached the server, so a failure partway
    // through only refreshes/resets what's true — never the half that's
    // still just a local draft.
    let scoresSaved = false;
    try {
      const jobs = await buildScoreJobs();
      if (jobs === null) return;
      if (jobs.length) {
        await runScoreJobs(jobs);
        scoresSaved = true;
      }
      await saveNotes();
      await loadDetail();
      if (scoresSaved) {
        setSavedFlash('All changes saved');
      } else {
        // scoresDirty was true (that's the only way "Save all" shows at
        // all) but there was nothing meaningful to actually send — say so
        // instead of implying the score edits were part of "All changes
        // saved" when nothing scores-related was ever persisted.
        setSavedFlash(notesSaved);
        setActionError('Scores: nothing to save yet — no score has changed.');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save changes');
      if (scoresSaved) {
        // Scores landed server-side, notes didn't — refresh ONLY the
        // scores half so it reflects what actually saved, but leave the
        // notes draft/dirty flag exactly as the user left them. A full
        // loadDetail()/seedDrafts() here would reseed notes too, silently
        // discarding whatever the user had drafted there.
        try {
          const d = await api.getFinalReviewDetail(projectId);
          // The typed notes are still compared with the ones they were typed over.
          setDetail((prev) => ({ ...d, notes: prev?.notes ?? null }));
          seedScoreDrafts(d);
        } catch {
          // Best-effort resync only — scores are already saved server-side
          // regardless of whether this particular refetch succeeds.
        }
      }
      // If scores themselves never landed (scoresSaved === false), nothing
      // reached the server at all — leave every draft/dirty flag exactly as
      // the user left them, matching handleSaveScores'/handleSaveNotes' own
      // failure paths (no loadDetail() call on failure).
    } finally {
      setSaving(false);
    }
  };

  const slot = useMemo(() => {
    const iso = detail?.project.final_review_at;
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [detail]);

  if (loading) {
    return <FinalReviewDetailSkeleton />;
  }
  if (error || !detail) {
    return (
      <div className="ta-page final-reviews">
        <div className="ta-page__empty">
          <div>
            <h2>Unable to load</h2>
            <p>{error ?? 'Failed to load the review'}</p>
          </div>
        </div>
      </div>
    );
  }

  const roleLabel: Record<string, string> = {
    instructor: 'Instructor', home: "You're the Meeting TA", review: "You're the Review TA", ta: 'Read-only',
  };

  const otherRoleNotes = (sid: string): { label: string; text: string }[] => {
    const out: { label: string; text: string }[] = [];
    const labels: Record<FinalReviewScoreRole, string> = { home: 'Meeting', review: 'Review', instructor: 'Prof' };
    (['home', 'review', 'instructor'] as const).forEach((role) => {
      if (role === noteRole) return;
      const text = savedRow(role, sid)?.notes;
      if (text) out.push({ label: labels[role], text });
    });
    return out;
  };

  const { homeIncompleteMembers, noteBlockedRoles, noteOnly, blockReasons } = checkScores(detail, {
    home: homeDraft, review: reviewDraft, instructor: instrDraft,
  });
  const scoresBlocked = blockReasons.length > 0;

  const canSaveScores = canEditHome || canEditReview || canEditInstructor;
  const showScoresBtn = scoresDirty && canSaveScores;
  const showNotesBtn = notesDirty && canEditNotes;
  const showCombined = showScoresBtn && showNotesBtn && !scoresBlocked;
  // `saving` too: a save takes the unsaved changes away a moment before it says that it is done.
  const pending = scoresDirty || notesDirty || saving;
  const showSavebar = pending || savedFlash !== null;
  const savebarMessage = scoresBlocked
    ? blockReasons.join(' · ')
    // Said here too: the page's own alert is far above the form.
    : pending ? (reviewForm.invalid.length ? `Unsaved changes · ${FIX_FIRST}` : 'Unsaved changes') : savedFlash;

  return (
    <div className="ta-page final-reviews frd">
      <header className="ta-page__topbar">
        <div className="ta-page__heading frd__heading">
          <button type="button" className="frd__back" onClick={() => navigate('/app/ta-review/final-reviews')}>
            <ArrowLeft size={16} /> All reviews
          </button>
          <h2 className="ta-page__title"><CalendarCheck size={20} /> {detail.project.name ?? 'Team review'}</h2>
          <span className="fr-badge">{roleLabel[viewerRole]}</span>
        </div>
        <div className="ta-page__topbar-actions">
          {detail.review_zoom_url && (
            <a className="fr-day__zoom" href={detail.review_zoom_url} target="_blank" rel="noreferrer">
              <Video size={14} /> Join Zoom
            </a>
          )}
        </div>
      </header>

      <div className="frd__meta">
        <span className="frd__meta-item">
          {slot ? `${formatReviewDay(slot)} · ${formatReviewTime(slot)}` : 'Not scheduled'}
        </span>
        <span className="frd__meta-item">
          Meeting TA: <strong>{detail.home_ta?.name ?? '—'}</strong>
        </span>
        <span className="frd__meta-item">
          Review TA: <strong>{detail.review_ta?.name ?? 'Open'}</strong>
        </span>
      </div>

      <Alert open={actionError !== null} tone="error" className="fr-error" onDismiss={() => setActionError(null)}>
        {actionError}
      </Alert>

      {/* ── Scores ─────────────────────────────────────────────── */}
      <section className="frd__card">
        <div className="frd__card-head">
          <h3 className="frd__card-title">Scores</h3>
          <span className="frd__card-hint">1.0–5.0 in steps of 0.1 · Meeting TA scores product / team / scrum; Review TA and instructor give one overall.</span>
        </div>

        <div className="frd__grid-wrap">
          <div className="frd__grid-scroll">
            <table className="frd__grid">
              <thead>
                <tr className="frd__grid-groups">
                  <th />
                  <th colSpan={3} className={canEditHome ? 'frd__col--editable' : ''}>Meeting TA</th>
                  <th className={canEditReview ? 'frd__col--editable' : ''}>Review TA</th>
                  <th className={canEditInstructor ? 'frd__col--editable' : ''}>Instructor</th>
                  {noteRole && <th>Note ({noteRole === 'instructor' ? 'Prof' : noteRole === 'home' ? 'Meeting' : 'Review'})</th>}
                </tr>
                <tr>
                  <th className="frd__col-student">Student</th>
                  <th>Product</th>
                  <th>Team</th>
                  <th>Scrum</th>
                  <th>Overall</th>
                  <th>Overall</th>
                  {noteRole && <th className="frd__col-note">Optional note</th>}
                </tr>
                {(canEditHome || canEditReview || canEditInstructor) && (
                  <tr className="frd__setall">
                    <th className="frd__setall-label">Set all ↓</th>
                    {(['product', 'team', 'scrum'] as const).map((f) => {
                      const col: SetAllColumn = f === 'product' ? 'home-product' : f === 'team' ? 'home-team' : 'home-scrum';
                      return (
                        <th key={f} data-label={SCORE_LABELS[f]}>
                          {canEditHome ? (
                            <span className="frd__setall-control">
                              <ScoreInput
                                value={setAllDraft[col] ?? ''}
                                label={`Set all ${f}`}
                                disabled={saving}
                                onChange={(v) => setSetAllDraft((prev) => ({ ...prev, [col]: v }))}
                                onEnter={() => applyColumn(col)}
                              />
                              <button
                                type="button"
                                className="frd__setall-apply"
                                title={`Apply to ${f} column`}
                                aria-label={`Apply to ${f} column`}
                                disabled={saving || !(setAllDraft[col] ?? '').trim()}
                                onClick={() => applyColumn(col)}
                              >
                                <Check size={13} />
                              </button>
                            </span>
                          ) : null}
                        </th>
                      );
                    })}
                    <th data-label={SCORE_LABELS.review}>
                      {canEditReview ? (
                        <span className="frd__setall-control">
                          <ScoreInput
                            value={setAllDraft.review ?? ''}
                            label="Set all review overall"
                            disabled={saving}
                            onChange={(v) => setSetAllDraft((prev) => ({ ...prev, review: v }))}
                            onEnter={() => applyColumn('review')}
                          />
                          <button
                            type="button"
                            className="frd__setall-apply"
                            title="Apply to review overall column"
                            aria-label="Apply to review overall column"
                            disabled={saving || !(setAllDraft.review ?? '').trim()}
                            onClick={() => applyColumn('review')}
                          >
                            <Check size={13} />
                          </button>
                        </span>
                      ) : null}
                    </th>
                    <th data-label={SCORE_LABELS.instructor}>
                      {canEditInstructor ? (
                        <span className="frd__setall-control">
                          <ScoreInput
                            value={setAllDraft.instructor ?? ''}
                            label="Set all instructor overall"
                            disabled={saving}
                            onChange={(v) => setSetAllDraft((prev) => ({ ...prev, instructor: v }))}
                            onEnter={() => applyColumn('instructor')}
                          />
                          <button
                            type="button"
                            className="frd__setall-apply"
                            title="Apply to instructor overall column"
                            aria-label="Apply to instructor overall column"
                            disabled={saving || !(setAllDraft.instructor ?? '').trim()}
                            onClick={() => applyColumn('instructor')}
                          >
                            <Check size={13} />
                          </button>
                        </span>
                      ) : null}
                    </th>
                    {noteRole && <th />}
                  </tr>
                )}
              </thead>
              <tbody>
                {detail.members.map((m) => {
                  const h = homeDraft[m.user_id] ?? { product: '', team: '', scrum: '', notes: '' };
                  const r = reviewDraft[m.user_id] ?? { overall: '', notes: '' };
                  const p = instrDraft[m.user_id] ?? { overall: '', notes: '' };
                  const extraNotes = otherRoleNotes(m.user_id);
                  const noteDraftValue = noteRole === 'home' ? h.notes : noteRole === 'review' ? r.notes : p.notes;
                  // A note without a score marks the viewer's own empty cells, as an incomplete row does.
                  const scoreMissing = (role: FinalReviewScoreRole) => role === noteRole && noteOnly(m.user_id);
                  const homeRowIncomplete = homeIncompleteMembers.has(m.user_id) || scoreMissing('home');
                  const rowNoteBlockedRoles = noteBlockedRoles(m.user_id);
                  return (
                    <tr key={m.user_id}>
                      <td className="frd__col-student">
                        <span className="frd__student">
                          <Avatar name={m.name ?? 'Student'} email={m.email} />
                          <span className="frd__student-name">{m.name ?? m.email ?? 'Student'}</span>
                        </span>
                        {extraNotes.length > 0 && (
                          <span className="frd__other-notes">
                            {extraNotes.map((n) => (
                              <span key={n.label} className="frd__other-note">{n.label}: {n.text}</span>
                            ))}
                          </span>
                        )}
                        {SCORE_ROLES.map((role) => (
                          <Fold key={role} open={rowNoteBlockedRoles.includes(role)}>
                            <span className="frd__clear-blocked">
                              {role === noteRole
                                ? 'Clear blocked: remove or save the note first'
                                : OTHER_ROLE_NOTE_BLOCK_MESSAGE[role]}
                            </span>
                          </Fold>
                        ))}
                      </td>
                      {(['product', 'team', 'scrum'] as const).map((f) => (
                        <td key={f} data-label={SCORE_LABELS[f]}>
                          {canEditHome ? (
                            <ScoreInput
                              value={h[f]}
                              label={`${f} for ${m.name}`}
                              disabled={saving}
                              invalid={homeRowIncomplete && h[f].trim() === ''}
                              onChange={(v) => setHomeField(m.user_id, f, v)}
                            />
                          ) : (
                            <span className="frd__score-read">{num(savedRow('home', m.user_id)?.[f] ?? null) || '–'}</span>
                          )}
                        </td>
                      ))}
                      <td data-label={SCORE_LABELS.review}>
                        {canEditReview ? (
                          <ScoreInput value={r.overall} label={`Review overall for ${m.name}`} disabled={saving}
                            invalid={scoreMissing('review')}
                            onChange={(v) => setOverallField('review', m.user_id, 'overall', v)} />
                        ) : (
                          <span className="frd__score-read">{num(savedRow('review', m.user_id)?.overall ?? null) || '–'}</span>
                        )}
                      </td>
                      <td data-label={SCORE_LABELS.instructor}>
                        {canEditInstructor ? (
                          <ScoreInput value={p.overall} label={`Instructor overall for ${m.name}`} disabled={saving}
                            invalid={scoreMissing('instructor')}
                            onChange={(v) => setOverallField('instructor', m.user_id, 'overall', v)} />
                        ) : (
                          <span className="frd__score-read">{num(savedRow('instructor', m.user_id)?.overall ?? null) || '–'}</span>
                        )}
                      </td>
                      {noteRole && (
                        <td className="frd__col-note">
                          <input
                            type="text"
                            className="frd__note-input"
                            placeholder="Optional note"
                            aria-label={`Note for ${m.name}`}
                            value={noteDraftValue}
                            disabled={saving}
                            onChange={(e) => {
                              if (noteRole === 'home') setHomeField(m.user_id, 'notes', e.target.value);
                              else setOverallField(noteRole, m.user_id, 'notes', e.target.value);
                            }}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="frd__avg">
                  <td className="frd__col-student">Team average (saved)</td>
                  {(['product', 'team', 'scrum'] as const).map((f) => (
                    <td key={f} data-label={SCORE_LABELS[f]}>{teamAverage(detail.members.map((m) => savedRow('home', m.user_id)?.[f]))}</td>
                  ))}
                  <td data-label={SCORE_LABELS.review}>{teamAverage(detail.members.map((m) => savedRow('review', m.user_id)?.overall))}</td>
                  <td data-label={SCORE_LABELS.instructor}>{teamAverage(detail.members.map((m) => savedRow('instructor', m.user_id)?.overall))}</td>
                  {noteRole && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="frd__grid-fade" aria-hidden="true" />
        </div>
      </section>

      {/* ── The class's review form, or the review notes ───────── */}
      {reviewForm.status === 'loading' && <NotesLines />}
      {reviewForm.status === 'error' && (
        <div className="frd__form">
          <Alert
            tone="error"
            title="The review form could not be loaded"
            actions={<Button size="sm" variant="outline" onClick={reviewForm.retry}>Try again</Button>}
          >
            You can still read and save the scores.
          </Alert>
          <EarlierNotes title="Review notes" subtitle="As they were last saved" content={detail.notes?.content} members={detail.members} />
        </div>
      )}
      {hasForm && projectId && (
        <div className="frd__form">
          <ErrorBoundary resetKey={projectId} fallback={<Alert tone="error">The review form could not be shown. Reload the page to try again.</Alert>}>
            <Suspense fallback={<NotesLines />}>
              <ReviewForm
                state={reviewForm}
                teamName={detail.project.name ?? 'The team'}
                projectId={projectId}
                disabled={saving}
                onReloaded={() => setActionError(null)}
              />
            </Suspense>
          </ErrorBoundary>
          <EarlierNotes content={detail.notes?.content} members={detail.members} />
        </div>
      )}
      {reviewForm.status === 'none' && (
        <section className="frd__card">
          <div className="frd__card-head">
            <h3 className="frd__card-title"><ClipboardList size={17} /> Review notes</h3>
            <span className="frd__card-hint">
              {canEditNotes
                ? 'The Review TA’s worksheet — filled during the review session.'
                : 'Filled by the team’s Review TA.'}
              {detail.notes?.updated_at && ` Last saved ${new Date(detail.notes.updated_at).toLocaleString()}.`}
            </span>
          </div>

          {FINAL_REVIEW_SECTIONS.map((section) => (
            <div key={section.key} className="frd__section">
              <h4 className="frd__section-title">{section.title}</h4>
              {section.hint && <p className="frd__section-hint">{section.hint}</p>}
              {section.fields.map((f) => (
                <label key={f.key} className="frd__field">
                  <span className="frd__field-label">{f.label}</span>
                  {canEditNotes ? (
                    <textarea
                      className="frd__textarea"
                      rows={3}
                      placeholder={f.placeholder}
                      value={notesDraft[f.key] ?? ''}
                      disabled={saving}
                      onChange={(e) => { setNotesDraft((prev) => ({ ...prev, [f.key]: e.target.value })); touchNotes(); }}
                    />
                  ) : (
                    <span className="frd__field-read">{(notesDraft[f.key] ?? '').trim() || '—'}</span>
                  )}
                </label>
              ))}
              {section.memberContributions && detail.members.map((m) => (
                <label key={m.user_id} className="frd__field frd__field--member">
                  <span className="frd__field-label">
                    <Avatar name={m.name ?? 'Student'} email={m.email} /> {m.name ?? m.email}
                  </span>
                  {canEditNotes ? (
                    <textarea
                      className="frd__textarea"
                      rows={2}
                      placeholder="What did they build / own?"
                      value={memberDraft[m.user_id] ?? ''}
                      disabled={saving}
                      onChange={(e) => { setMemberDraft((prev) => ({ ...prev, [m.user_id]: e.target.value })); touchNotes(); }}
                    />
                  ) : (
                    <span className="frd__field-read">{(memberDraft[m.user_id] ?? '').trim() || '—'}</span>
                  )}
                </label>
              ))}
            </div>
          ))}
        </section>
      )}

      {(canSaveScores || canEditNotes) && (
        <div className="frd__savebar-place">
          <SaveBar open={showSavebar}>
            <span className="frd__savebar-msg" role="status" ref={messageRef}>
              <SwapLabel name={scoresBlocked ? 'blocked' : pending ? 'unsaved' : (savedFlash ?? '')}>
                {!scoresBlocked && !pending && <DrawnCheck size={14} />}
                {savebarMessage}
              </SwapLabel>
            </span>

            <Fade open={undoColumn !== null}>
              <span className="frd__savebar-undo">
                {undoColumn && COLUMN_LABELS[undoColumn]} applied to everyone.
                <button type="button" className="frd__undo-btn" disabled={saving} onClick={undoColumnApply}>Undo</button>
              </span>
            </Fade>

            <Fade open={showScoresBtn || showNotesBtn} className="frd__savebar-actions">
              {showCombined ? (
                <button type="button" className="fr-btn fr-btn--primary" disabled={saving || reviewForm.reloading} onClick={() => void handleSaveAll()}>
                  {saving ? 'Saving…' : 'Save all'}
                </button>
              ) : (
                <>
                  {showScoresBtn && (
                    <button
                      type="button"
                      className="fr-btn fr-btn--primary"
                      disabled={saving || scoresBlocked}
                      onClick={() => void handleSaveScores()}
                    >
                      {saving ? 'Saving…' : 'Save scores'}
                    </button>
                  )}
                  {showNotesBtn && (
                    <button type="button" className="fr-btn fr-btn--primary" disabled={saving || reviewForm.reloading} onClick={() => void handleSaveNotes()}>
                      {saving ? 'Saving…' : hasForm ? 'Save answers' : 'Save notes'}
                    </button>
                  )}
                </>
              )}
            </Fade>
          </SaveBar>
        </div>
      )}
    </div>
  );
};

export default FinalReviewDetail;
