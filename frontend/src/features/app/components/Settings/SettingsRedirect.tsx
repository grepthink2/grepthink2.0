import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { openSettings, type SettingsSection } from '@/lib/openSettings';

const SECTIONS: readonly SettingsSection[] = ['profile', 'email', 'calendar', 'apps'];

/**
 * `/app/settings/:section` (`profile`, `email`, `calendar`, `apps`): the address an email's "Email settings"
 * link opens. Settings is a modal, so this goes to Home and asks the shell to open Settings on the
 * section (`openSettings`); any other section is Home alone. Signed out, ProtectedRoute has
 * already sent the reader through /login and back here.
 *
 * A lazy route: its code loads after the shell has mounted, so the shell is listening when it asks,
 * and nothing of it is in the first download.
 */
export default function SettingsRedirect() {
  const { section } = useParams<{ section: string }>();
  const asked = SECTIONS.find((name) => name === section) ?? null;

  useEffect(() => {
    if (asked) openSettings(asked);
  }, [asked]);

  return <Navigate to="/app/home" replace />;
}
