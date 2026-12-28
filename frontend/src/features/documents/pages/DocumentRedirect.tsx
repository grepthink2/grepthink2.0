import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FileX } from 'lucide-react';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import PageFallback from '@features/app/components/PageFallback';
import DocumentUnavailable from '../components/DocumentUnavailable';
import { documentPath } from '../utils/documentLinks';

/**
 * `/app/documents/:documentId`, for a link that knows only the document (a "document finalized"
 * notification): reads the document and opens it under its project, in place of this address.
 */
export default function DocumentRedirect() {
  const { documentId } = useParams<{ documentId: string }>();
  const navigate = useNavigate();
  const [failure, setFailure] = useState<{ documentId: string; status: number } | null>(null);

  useEffect(() => {
    if (!documentId) return;
    let active = true;
    // A promise chain: react-hooks/set-state-in-effect accepts setState in its callbacks.
    api
      .getDocument(documentId)
      .then((doc) => {
        if (active) navigate(documentPath(doc.document.project_id, documentId), { replace: true });
      })
      .catch((err: unknown) => {
        if (active) setFailure({ documentId, status: err instanceof ApiError ? err.status : 0 });
      });
    return () => { active = false; };
  }, [documentId, navigate]);

  const failed = failure && failure.documentId === documentId ? failure : null;
  if (!failed) return <PageFallback />;
  const reason = failed.status === 404 ? 'not_found' : failed.status === 403 ? 'forbidden' : null;
  return (
    <div className={reason === 'not_found' ? 'document-page document-page--missing' : 'document-page'}>
      {reason ? <DocumentUnavailable reason={reason} /> : (
        <EmptyState
          icon={<FileX size={28} />}
          titleAs="h1"
          title="Couldn’t open the document"
          description="Try again in a moment."
        />
      )}
    </div>
  );
}
