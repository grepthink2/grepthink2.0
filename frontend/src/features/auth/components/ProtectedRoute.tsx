import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/auth';

/**
 * Renders child routes only when the user has a session and a role.
 * No session: redirects to /login and stores the current path, query and hash for the password
 * login to return to (a Google sign-in does not: `lib/returnTo.ts` remembers only the consent page).
 * A session whose profile has no role yet (a Google signup that has not chosen one):
 * redirects to /select, because every role-gated endpoint would refuse them in here.
 */
export const ProtectedRoute: React.FC = () => {
  const { session, loading, needsRole } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="protected-route-loading" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        Loading...
      </div>
    );
  }

  if (!session) {
    // The whole location, so a link such as a board's `?view=burnup&sprint=…` comes back intact.
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  if (needsRole) {
    return <Navigate to="/select" replace />;
  }

  return <Outlet />;
};
