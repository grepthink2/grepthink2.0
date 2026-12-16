/**
 * OAuth callback handler for the PKCE flow.
 *
 * With detectSessionInUrl enabled (the default), the Supabase SDK
 * automatically detects the ?code= parameter on this page and exchanges
 * it for a session — using the PKCE verifier it stored in localStorage
 * when signInWithOAuth was called. We listen for the resulting SIGNED_IN
 * event and then route the user (`pathAfterCallback` in `afterSignIn.ts`):
 *
 *   - to /select (role selection) if this is their first login and no
 *     profile row exists yet.
 *   - to /app/home if they already have a profile, or back to the connected-app consent page
 *     that sent them to log in (lib/returnTo.ts).
 *   - back to /login with an error message on any failure.
 *
 * A password sign-up's confirmation link lands here too when the dashboard's "Confirm signup"
 * template still uses `{{ .ConfirmationURL }}` (SignUp's `emailRedirectTo`, `?source=signup`).
 * That account gets the routing AuthConfirm gives a `token_hash` link: create-user, then the
 * profile step or the app.
 *
 * We also check getSession() immediately on mount in case the SDK already
 * finished the exchange synchronously (e.g. the user refreshed the page).
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabaseClient';

const AuthCallback: React.FC = () => {
  const navigate = useNavigate();
  const [status, setStatus] = React.useState<string>('Completing sign-in...');

  React.useEffect(() => {
    let cancelled = false;
    // The routing is its own chunk (this page is in the entry chunk), fetched while the SDK
    // exchanges the code.
    const afterSignIn = import('@features/auth/afterSignIn');
    afterSignIn.catch(() => undefined); // a failed load is handled where it is awaited

    const redirectToLogin = (reason: string) => {
      if (cancelled) return;
      setStatus('Sign-in failed. Redirecting...');
      navigate('/login?error=' + encodeURIComponent(reason), { replace: true });
    };

    // Surface explicit OAuth errors forwarded in the URL.
    const url = new URL(window.location.href);
    const oauthError =
      url.searchParams.get('error_description') || url.searchParams.get('error');
    if (oauthError) {
      redirectToLogin(oauthError);
      return;
    }

    // 'source' is set by whichever page initiated the OAuth flow:
    //   source=signup  → new users are allowed and routed to /select
    //   source=login   → new users are rejected with a friendly error
    const source = url.searchParams.get('source');

    const routeUser = async (session: Session) => {
      if (cancelled) return;
      // Signed in whatever happens next: a failure sends them to the app, where Home shows
      // the backend's state.
      let next: string | { loginError: string } = '/app/home';
      try {
        const { pathAfterCallback } = await afterSignIn;
        next = await pathAfterCallback(session.user, source);
      } catch (err) {
        console.error('[AuthCallback] routing failed:', err);
      }
      if (cancelled) return;
      if (typeof next === 'string') navigate(next, { replace: true });
      else redirectToLogin(next.loginError);
    };

    // Listen for the SIGNED_IN event the SDK fires after it auto-exchanges
    // the ?code= parameter on this page.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (cancelled) return;
        // SIGNED_IN fires for OAuth logins.
        // USER_UPDATED fires after email confirmation links are clicked.
        if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session) {
          subscription.unsubscribe();
          void routeUser(session);
        }
      },
    );

    // Fallback: if the SDK already exchanged the code synchronously before
    // our listener registered (or the user refreshed), pick up the session
    // from getSession() directly.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled || !session) return;
      subscription.unsubscribe();
      void routeUser(session);
    });

    // Safety net: redirect to login if nothing resolves within 15 s.
    const timeout = setTimeout(() => {
      if (!cancelled) {
        redirectToLogin('Sign-in timed out. Please try again.');
      }
    }, 15000);

    return () => {
      cancelled = true;
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, [navigate]);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
      }}
    >
      {status}
    </div>
  );
};

export default AuthCallback;
