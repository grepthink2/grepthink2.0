import { useId, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { TabPanel, Tabs } from '@/components/Tabs/Tabs';
import { RELEASES, type Release, type ReleaseSectionKind } from '../releaseNotes';
import { isReleaseNew } from '../seenStore';
import { ReleaseEntry } from './ReleaseEntry';

/** The tabs, in order. The notes files' own headings are New, Improved and Fixed. */
const KINDS: readonly { value: ReleaseSectionKind; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'improved', label: 'Improved' },
  { value: 'fixed', label: 'Fixes' },
];
const has = (release: Release, kind: ReleaseSectionKind) => release.sections.some((s) => s.kind === kind);

export interface ReleaseFeedProps {
  /** Newest first. @default every file in notes/ */
  releases?: Release[];
  /**
   * Releases newer than this carry "New"; null (a first visit) marks only the newest. The host passes
   * the value the modal opened with, so the markers stay put while it is open.
   */
  lastSeen: string | null;
  /** 'dark' inside a `Modal tone="dark"`. @default 'light' */
  tone?: 'light' | 'dark';
}

/**
 * The What's new modal's content, ported from design/components/releases/ReleaseFeed.jsx: the releases
 * newest first with their "New" markers, or the card EmptyState when there is none. Codebase-side: three
 * tabs, New, Improved and Fixes, show one kind of change at a time, across the releases that have any. They
 * stay in view while the list scrolls, and open on the first kind the newest release has. This module is the
 * feed's lazy chunk (loadReleaseFeed), with the parsed notes and MarkdownText; the loading and failed
 * states belong to WhatsNewModal, which is there before the chunk is.
 */
export default function ReleaseFeed({ releases = RELEASES, lastSeen, tone = 'light' }: ReleaseFeedProps) {
  const dark = tone === 'dark' ? 'gt-release-feed--dark' : '';
  const [kind, setKind] = useState<ReleaseSectionKind>(() => releases[0]?.sections[0]?.kind ?? 'new');
  const idBase = useId();
  const feed = useRef<HTMLDivElement>(null);
  if (!releases.length) {
    return (
      <div className={['gt-release-feed', 'gt-release-feed--empty', dark].filter(Boolean).join(' ')}>
        <EmptyState
          variant="card"
          icon={<FileText size={16} aria-hidden="true" />}
          title="No release notes yet"
          description="Every version from 0.91.0 on comes with its notes. They appear here."
        />
      </div>
    );
  }
  const newest = releases[0].version;
  return (
    <div ref={feed} className={['gt-release-feed', dark].filter(Boolean).join(' ')}>
      <div className="gt-release-feed__tabs">
        <Tabs
          tabs={KINDS.map((tab) => ({ ...tab, disabled: !releases.some((release) => has(release, tab.value)) }))}
          value={kind}
          onChange={(next) => {
            setKind(next);
            feed.current?.scrollIntoView?.({ block: 'start' });
          }}
          ariaLabel="Kinds of change"
          idBase={idBase}
        />
      </div>
      {KINDS.map(({ value }) => (
        // The modal's body is the focusable scroll region already.
        <TabPanel key={value} value={value} active={value === kind} idBase={idBase} focusable={false}>
          {releases.filter((release) => has(release, value)).map((release) => (
            <ReleaseEntry
              key={release.version}
              release={release}
              kind={value}
              isNew={isReleaseNew(release.version, lastSeen, newest)}
            />
          ))}
        </TabPanel>
      ))}
    </div>
  );
}
