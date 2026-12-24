import { Badge } from '@/components/Badge/Badge';
import MarkdownText from '@/components/Markdown/MarkdownText';
import type { Release, ReleaseSectionKind } from '../releaseNotes';
import { formatReleaseDate } from '../releaseDate';

export interface ReleaseEntryProps {
  release: Release;
  /** The kind of change to show. A release with none of it draws nothing. */
  kind: ReleaseSectionKind;
  /** Newer than the release this browser last saw: the "New" marker beside the date. @default false */
  isNew?: boolean;
  /** The date heading's element. @default 'h3' */
  titleAs?: 'h2' | 'h3' | 'h4' | 'h5';
  className?: string;
}

/**
 * One release, ported from design/components/releases/ReleaseEntry.jsx: its date written out as the
 * heading, its version beside it, the "New" marker when it applies, then its list of one kind of change
 * (MarkdownText). Codebase-side: the design stacks every kind under a caps label, and here the feed's tabs
 * name the kind. The feed draws the hairline between entries.
 */
export function ReleaseEntry({ release, kind, isNew = false, titleAs: Title = 'h3', className = '' }: ReleaseEntryProps) {
  const section = release.sections.find((s) => s.kind === kind);
  if (!section) return null;
  return (
    <article className={['gt-release', isNew ? 'gt-release--new' : '', className].filter(Boolean).join(' ')}>
      <header className="gt-release__head">
        <Title className="gt-release__date">
          <time dateTime={release.date}>{formatReleaseDate(release.date)}</time>
        </Title>
        <span className="gt-release__version">{release.version}</span>
        {isNew && <Badge status="release.new" size="sm" className="gt-release__marker" />}
      </header>
      <div className="gt-release__group">
        <MarkdownText className="gt-release__list" variant="compact">{section.markdown}</MarkdownText>
      </div>
    </article>
  );
}
