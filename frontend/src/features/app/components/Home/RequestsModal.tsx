import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { useNow } from '@/lib/useNow';
import { api } from '@/lib/api';
import {
  avatarBgFromEmail,
  displayNameFromEmail,
  formatAwaitingMeta,
  formatRequestedMeta,
  incomingRowsFromApi,
  initialsFromEmail,
  outgoingRowsFromApi,
  type IncomingRequestRow,
  type OutgoingRequestRow,
} from '@/features/app/utils/joinRequests';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { FoldList } from '@/components/Fold/Fold';
import { Modal } from '@/components/Modal/Modal';
import { Spinner } from '@/components/Spinner/Spinner';
import { TabPanel, Tabs } from '@/components/Tabs/Tabs';
import { listReads } from './listReads';
import { passFocus } from './passFocus';
import './RequestsModal.scss';

export type RequestsTab = 'incoming' | 'outgoing';

interface RequestRows {
  incoming: IncomingRequestRow[];
  outgoing: OutgoingRequestRow[];
}

type RequestAction = 'accept' | 'reject' | 'dismiss';

const NO_ROWS: RequestRows = { incoming: [], outgoing: [] };

/** Both request directions (incoming includes team invites), or null if a read fails. */
async function fetchRequestRows(classId: string): Promise<RequestRows | null> {
  try {
    const [{ requests: joinRequests }, invitesRes, outgoingRes] = await Promise.all([
      api.getIncomingJoinRequests(classId),
      api.getPendingTeamInvites(classId),
      api.getMyJoinRequests(classId),
    ]);
    return {
      incoming: incomingRowsFromApi(joinRequests, invitesRes.requests ?? []),
      outgoing: outgoingRowsFromApi(outgoingRes.requests ?? []),
    };
  } catch {
    return null;
  }
}

export interface RequestsModalProps {
  isOpen: boolean;
  onClose: () => void;
  classId: string | undefined;
  onRequestsChanged?: () => void;
  /** The tab it opens on. @default 'incoming' */
  initialTab?: RequestsTab;
}

function IncomingCard({
  row, answering, onAccept, onReject,
}: {
  row: IncomingRequestRow;
  answering: RequestAction | undefined;
  onAccept: (row: IncomingRequestRow) => void;
  onReject: (row: IncomingRequestRow) => void;
}) {
  const who = displayNameFromEmail(row.counterpartyEmail);
  const requestedMeta = formatRequestedMeta(row.requestedAt, useNow());
  const subtext =
    row.kind === 'team_invite'
      ? `${who} invited you to join this project`
      : `${who} wants to join this project`;
  return (
    <div className="requests-modal__card" data-row={row.requestId}>
      <div
        className="requests-modal__avatar"
        style={{ backgroundColor: avatarBgFromEmail(row.counterpartyEmail) }}
      >
        {initialsFromEmail(row.counterpartyEmail)}
      </div>
      <div className="requests-modal__card-main">
        <h3 className="requests-modal__card-title">{row.projectName}</h3>
        <p className="requests-modal__card-sub">{subtext}</p>
        {row.kind === 'join_request' && row.message ? (
          <p className="requests-modal__card-message">&ldquo;{row.message}&rdquo;</p>
        ) : null}
        <div className="requests-modal__badges">
          <span className="requests-modal__badge">
            {row.memberCount} {row.memberCount === 1 ? 'Member' : 'Members'}
          </span>
          <span className="requests-modal__badge">Incoming</span>
          {row.kind === 'team_invite' ? (
            <span className="requests-modal__badge requests-modal__badge--purple">
              Invitation
            </span>
          ) : null}
        </div>
        {requestedMeta ? (
          <div className="requests-modal__meta">
            <Clock size={14} aria-hidden />
            {requestedMeta}
          </div>
        ) : null}
        <div className="requests-modal__actions">
          <Button
            size="sm"
            loading={answering === 'accept'}
            loadingLabel="Accepting…"
            disabled={answering !== undefined && answering !== 'accept'}
            data-action="accept"
            onClick={() => onAccept(row)}
          >
            Accept
          </Button>
          <Button
            size="sm"
            variant="danger"
            loading={answering === 'reject'}
            loadingLabel="Declining…"
            disabled={answering !== undefined && answering !== 'reject'}
            data-action="reject"
            onClick={() => onReject(row)}
          >
            Decline
          </Button>
        </div>
      </div>
    </div>
  );
}

function OutgoingCard({
  row, answering, onDismiss,
}: {
  row: OutgoingRequestRow;
  answering: RequestAction | undefined;
  onDismiss: (row: OutgoingRequestRow) => void;
}) {
  const denied = row.status === 'rejected';
  const awaitingMeta = formatAwaitingMeta(row.requestedAt, useNow());
  return (
    <div className="requests-modal__card" data-row={row.requestId}>
      {row.imageUrl ? (
        <img
          src={row.imageUrl}
          alt={row.projectName}
          className="requests-modal__avatar requests-modal__avatar--thumbnail"
        />
      ) : (
        <div
          className="requests-modal__avatar"
          style={{ backgroundColor: avatarBgFromEmail(row.projectName) }}
        >
          {row.projectName.trim()[0]?.toUpperCase() ?? '?'}
        </div>
      )}
      <div className="requests-modal__card-main">
        <h3 className="requests-modal__card-title">{row.projectName}</h3>
        {denied ? (
          <p className="requests-modal__card-sub">
            Your request to join this project was denied
          </p>
        ) : row.courseLabel ? (
          <p className="requests-modal__card-sub">{row.courseLabel}</p>
        ) : null}
        <div className="requests-modal__badges">
          <span className="requests-modal__badge">
            {row.memberCount} {row.memberCount === 1 ? 'Member' : 'Members'}
          </span>
          {row.sponsorCompany ? (
            <span className="requests-modal__badge">Company Sponsored</span>
          ) : null}
          {denied ? (
            <span className="requests-modal__badge requests-modal__badge--denied">
              Denied
            </span>
          ) : (
            <span className="requests-modal__badge requests-modal__badge--purple">
              Outgoing
            </span>
          )}
        </div>
        {denied ? (
          <div className="requests-modal__actions">
            <Button
              size="sm"
              variant="danger"
              loading={answering === 'dismiss'}
              loadingLabel="Dismissing…"
              data-action="dismiss"
              onClick={() => onDismiss(row)}
            >
              Dismiss
            </Button>
          </div>
        ) : awaitingMeta ? (
          <div className="requests-modal__meta">
            <Clock size={14} aria-hidden />
            {awaitingMeta}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const RequestsModal: React.FC<RequestsModalProps> = ({
  isOpen,
  onClose,
  classId,
  onRequestsChanged,
  initialTab = 'incoming',
}) => {
  const [activeTab, setActiveTab] = useState<RequestsTab>(initialTab);
  // Null while it loads. Every opening loads again.
  const [rows, setRows] = useState<RequestRows | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The last accept, decline or dismiss that failed. It is kept apart from
  // `error`, which a load resets, so it survives the reload after the failure.
  const [actionError, setActionError] = useState<string | null>(null);
  // What is being answered, by request, so that answering one leaves another's button as it is.
  const [answering, setAnswering] = useState<Record<string, RequestAction | undefined>>({});
  const idBase = useId();
  const sheetRef = useRef<HTMLDivElement>(null);

  // Opening the modal, or switching class or `initialTab` while it is open, starts
  // over on `initialTab` with a fresh load. That reset happens while rendering; the
  // effect below only fetches. Closing resets nothing: the sheet shows its rows as it leaves.
  const [prevProps, setPrevProps] = useState({ isOpen: false, classId, initialTab });
  if (prevProps.isOpen !== isOpen || prevProps.classId !== classId || prevProps.initialTab !== initialTab) {
    setPrevProps({ isOpen, classId, initialTab });
    if (isOpen) {
      setActiveTab(initialTab);
      setActionError(null);
      setError(null);
      setRows(classId ? null : NO_ROWS);
    }
  }

  const loads = useRef(listReads());
  const load = useCallback(async (id: string) => {
    const own = loads.current.start();
    const found = await fetchRequestRows(id);
    if (!loads.current.isNewest(own)) return;
    const loaded = found && { incoming: loads.current.current(own, found.incoming), outgoing: loads.current.current(own, found.outgoing) };
    // Rows already on show stay when they can't be read again.
    setRows((now) => loaded ?? now ?? NO_ROWS);
    setError(loaded ? null : 'Could not load requests. Please try again.');
  }, []);

  useEffect(() => {
    if (!isOpen || !classId) return undefined;
    const reads = loads.current;
    void load(classId);
    return () => {
      // A load still under way no longer counts.
      reads.start();
    };
  }, [isOpen, classId, initialTab, load]);

  /** Answers one request: its card folds away once the answer is in; a failure says so and reads the lists again. */
  const answer = useCallback(
    async (requestId: string, action: RequestAction, send: (id: string) => Promise<unknown>, failed: string) => {
      setActionError(null);
      setAnswering((now) => ({ ...now, [requestId]: action }));
      try {
        await send(requestId);
        loads.current.answered(requestId);
        const sheet = sheetRef.current;
        passFocus(sheet, requestId, sheet?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'));
        setRows((now) => now && {
          incoming: now.incoming.filter((r) => r.requestId !== requestId),
          outgoing: now.outgoing.filter((r) => r.requestId !== requestId),
        });
        onRequestsChanged?.();
      } catch {
        setActionError(failed);
        if (classId) await load(classId);
      } finally {
        setAnswering((now) => ({ ...now, [requestId]: undefined }));
      }
    },
    [classId, load, onRequestsChanged],
  );

  const handleAccept = (row: IncomingRequestRow) =>
    void answer(row.requestId, 'accept', (id) => api.acceptProjectJoinRequest(id), 'Could not accept this request. Please try again.');
  const handleReject = (row: IncomingRequestRow) =>
    void answer(row.requestId, 'reject', (id) => api.rejectProjectJoinRequest(id), 'Could not decline this request. Please try again.');
  const handleDismiss = (row: OutgoingRequestRow) =>
    void answer(row.requestId, 'dismiss', (id) => api.dismissJoinRequest(id), 'Could not dismiss this request. Please try again.');

  const loading = rows === null;
  const incoming = rows?.incoming ?? NO_ROWS.incoming;
  const outgoing = rows?.outgoing ?? NO_ROWS.outgoing;

  const panel = (tab: RequestsTab) => {
    if (!classId) return <p className="requests-modal__empty">Select a class to view your requests.</p>;
    if (loading) {
      return (
        <p className="requests-modal__loading">
          <Spinner decorative />
          Loading requests…
        </p>
      );
    }
    return (
      <div className="requests-modal__rows">
        {tab === 'incoming' ? (
          <FoldList
            className="requests-modal__list"
            items={incoming}
            itemKey={(row) => row.requestId}
            empty={<p className="requests-modal__empty">No incoming requests right now.</p>}
            renderItem={(row) => (
              <IncomingCard row={row} answering={answering[row.requestId]} onAccept={handleAccept} onReject={handleReject} />
            )}
          />
        ) : (
          <FoldList
            className="requests-modal__list"
            items={outgoing}
            itemKey={(row) => row.requestId}
            empty={<p className="requests-modal__empty">No outgoing requests right now.</p>}
            renderItem={(row) => <OutgoingCard row={row} answering={answering[row.requestId]} onDismiss={handleDismiss} />}
          />
        )}
      </div>
    );
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Requests"
      subtitle="Review join requests for your projects and track requests you've sent."
      width={640}
      closeDisabled={Object.values(answering).some(Boolean)}
      glideKey={`${activeTab} ${loading ? 'loading' : 'shown'}`}
      ref={sheetRef}
      tabs={
        <>
          <Tabs<RequestsTab>
            ariaLabel="Request direction"
            idBase={idBase}
            value={activeTab}
            onChange={setActiveTab}
            tabs={[
              { value: 'incoming', label: 'Incoming', count: incoming.length || undefined },
              { value: 'outgoing', label: 'Outgoing', count: outgoing.length || undefined },
            ]}
          />
          <Alert tone="error" open={actionError !== null} className="requests-modal__error">{actionError}</Alert>
          <Alert tone="error" open={error !== null} className="requests-modal__error">{error}</Alert>
        </>
      }
    >
      <TabPanel value="incoming" idBase={idBase} active={activeTab === 'incoming'} focusable={incoming.length === 0}>
        {panel('incoming')}
      </TabPanel>
      <TabPanel value="outgoing" idBase={idBase} active={activeTab === 'outgoing'}>
        {panel('outgoing')}
      </TabPanel>
    </Modal>
  );
};

export default RequestsModal;
