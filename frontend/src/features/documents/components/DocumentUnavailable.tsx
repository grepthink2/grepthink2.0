import type { ReactNode } from 'react';
import { FileX } from 'lucide-react';
import { EmptyState } from '@components/EmptyState/EmptyState';

/** Why a document can't be shown: the API answered 404 (`not_found`) or 403 (`forbidden`). */
export type DocumentUnavailableReason = 'not_found' | 'forbidden';

const COPY: Record<DocumentUnavailableReason, { title: string; description: string }> = {
  not_found: { title: 'This document is not here', description: 'It may have been deleted.' },
  forbidden: { title: 'You can’t read this document', description: 'A team’s documents are for the team and its class staff.' },
};

interface DocumentUnavailableProps {
  reason: DocumentUnavailableReason;
  /** Shows the crossed-out file in the icon well. @default true */
  icon?: boolean;
  action?: ReactNode;
}

/**
 * The page's heading when a document is missing or not the reader's to see, in the same words on the
 * document's page and on the link that knows only the document.
 */
export default function DocumentUnavailable({ reason, icon = true, action }: DocumentUnavailableProps) {
  const { title, description } = COPY[reason];
  return (
    <EmptyState
      icon={icon ? <FileX size={28} /> : undefined}
      title={title}
      description={description}
      action={action}
      titleAs="h1"
    />
  );
}
