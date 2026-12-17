/**
 * `/auth/callback`: where a PKCE `?code=` link lands, in the browser that started it.
 *
 * Three flows arrive here:
 *   - Google sign-in and sign-up (`signInWithOAuth`, `?source=login` or `?source=signup`).
 *   - A password sign-up's confirmation link when the dashboard's "Confirm signup" template
 *     still uses `{{ .ConfirmationURL }}` (SignUp's `emailRedirectTo`, `?source=signup`). The
 *     checked-in template links to `/auth/confirm?token_hash=…` instead, which AuthConfirm
 *     handles; which one is live is a dashboard setting.
 *   - A login email change's link from the default "Change Email Address" template
 *     (ChangeEmailModal, `?source=email-change`).
 *
 * With detectSessionInUrl enabled (the default), the Supabase SDK detects the `?code=` and
 * exchanges it for a session with the PKCE verifier it stored in localStorage. We wait for that
 * session and route it with `pathAfterCallback` (`afterSignIn.ts`):
 *
 *   - a password sign-up's confirmation: create-user, then as any sign-in (below).
 *   - a profile with no role (the sign-up trigger made the row, but a Google sign-up carries
 *     none): to /select, or from the login page back to /login with "please sign up first".
 *   - otherwise to /complete-profile while the profile has no first or last name, else back to
 *     the connected-app consent page that sent them to log in (lib/returnTo.ts) or /app/home.
 *   - back to /login with an error message when the URL carries an OAuth error or nothing
 *     resolves within 15 seconds.
 *
 * We also check getSession() immediately on mount in case the SDK already
 * finished the exchange (e.g. the user refreshed the page).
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

    // 'source' is set by whichever page started the flow:
    //   source=signup        → a Google account with no role goes to /select; a password
    //                          sign-up's confirmation is provisioned with create-user
    //   source=login         → a Google account with no role is sent back to /login
    //   source=email-change  → routed as any sign-in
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
        // The SDK fires SIGNED_IN once it has exchanged the code, for a Google sign-in and for
        // an email link alike. A USER_UPDATED with a session is routed the same way.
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
