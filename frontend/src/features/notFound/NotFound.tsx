import { FileX } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Button } from '@components/Button/Button';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { Slug } from '@components/Slug/Slug';
import { useAuth } from '@/lib/auth';
import './NotFound.scss';

/**
 * An address the app does not have. On its own it is the page inside the shell; NotFoundPage puts it between
 * the public header and footer. The server answers 200 for every address, so the page itself asks search
 * engines not to index it (React moves the tag to the head).
 */
export default function NotFound() {
  const { key } = useLocation();
  const { session, loading } = useAuth();

  // Nothing until the session is known, so the button never changes under the pointer.
  let action;
  if (session) action = <Button to="/app/home">Go to Home</Button>;
  else if (!loading) action = <Button to="/">Go to the start page</Button>;

  return (
    <div className="not-found">
      <meta name="robots" content="noindex" />
      <EmptyState
        icon={<FileX size={28} />}
        title="This page is not here"
        titleAs="h1"
        description="The address may be mistyped, or the page may have moved."
        action={action}
      />
      <Slug visit={key} />
    </div>
  );
}
