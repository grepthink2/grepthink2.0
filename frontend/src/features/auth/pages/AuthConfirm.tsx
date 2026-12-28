/**
 * Handles Supabase email links that carry token_hash (password recovery,
 * email confirmation, a login email change). Uses verifyOtp so the flow works
 * when the user opens the link in a different browser or device — unlike PKCE
 * ?code= exchange.
 *
 * A sign-up confirmation (`type` `email` or `signup`) ignores `next`: the confirmed account is
 * provisioned and routed like any sign-up (`afterSignIn.ts`), to the profile step while it has
 * no name. A recovery link goes to `next` or the reset form; any other link (an email change, a
 * magic link, an invite) to `next` or the app. A refused link offers what fits its type: a
 * recovery link a new reset link, a sign-up link to log in or sign up again, any other to log in.
 */
import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { EmailOtpType } from '@supabase/supabase-js';
import { Fold } from '@/components/Fold/Fold';
import { DrawnCheck, SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { supabase } from '@/lib/supabaseClient';
import GradientBackgroundWrapper from '@features/auth/components/GradientBackGroundWrapper';
import { pathAfterConfirmedSignUp } from '@features/auth/afterSignIn';
import './AuthConfirm.scss';

const SIGNUP_TYPES: ReadonlySet<string> = new Set(['email', 'signup']);

type LinkKind = 'signup' | 'recovery' | 'other';

function linkKind(type: string | null): LinkKind {
  if (type && SIGNUP_TYPES.has(type)) return 'signup';
  return type === 'recovery' ? 'recovery' : 'other';
}

const AuthConfirm: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [confirmed, setConfirmed] = React.useState(false);
  const [error, setError] = React.useState('');
  const kind = linkKind(searchParams.get('type'));

  React.useEffect(() => {
    // Supabase Site URL may include /auth/confirm, producing a doubled path in
    // the email link. Normalise so query params stay but the path is clean.
    if (window.location.pathname !== '/auth/confirm') {
      window.history.replaceState(
        {},
        document.title,
        `/auth/confirm${window.location.search}${window.location.hash}`,
      );
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;

    const confirm = async () => {
      const tokenHash = searchParams.get('token_hash');
      const type = searchParams.get('type') as EmailOtpType | null;
      // A recovery link opens the reset form. Any other link lands in the app: after an email
      // change the backend mirrors the new address on the next profile read. Sign-up links
      // ignore `next` below.
      const next = searchParams.get('next') || (type === 'recovery' ? '/reset-password' : '/app/home');

      if (!tokenHash || !type) {
        if (!cancelled) {
          setError('Invalid or expired confirmation link.');
        }
        return;
      }

      const { data, error: verifyError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (cancelled) return;

      if (verifyError) {
        setError(
          SIGNUP_TYPES.has(type)
            ? 'This link is invalid or has expired.'
            : verifyError.message,
        );
        return;
      }

      setConfirmed(true);
      if (SIGNUP_TYPES.has(type)) {
        const user = data.user ?? data.session?.user;
        const path = user ? await pathAfterConfirmedSignUp(user) : '/login';
        if (!cancelled) navigate(path, { replace: true });
        return;
      }
      const destination = next.startsWith('/') ? next : `/${next}`;
      navigate(destination, { replace: true });
    };

    void confirm();
    return () => {
      cancelled = true;
    };
  }, [navigate, searchParams]);

  return (
    <>
      <GradientBackgroundWrapper />
      <div className="authConfirm">
        <div className="authConfirm__card">
          <h1 className="authConfirm__title">Almost there</h1>
          <Fold open={!error}>
            <p className="authConfirm__status">
              <SwapLabel name={confirmed ? 'confirmed' : 'confirming'}>
                {confirmed ? <><DrawnCheck /> Success! Redirecting…</> : 'Confirming your link…'}
              </SwapLabel>
            </p>
          </Fold>
          <Fold open={Boolean(error)}>
            <p className="authConfirm__error" role="alert">
              {error}
            </p>
            {kind === 'recovery' ? (
              <>
                <button
                  type="button"
                  className="authConfirm__button"
                  onClick={() => navigate('/forgot-password')}
                >
                  Request a new reset link
                </button>
                <button
                  type="button"
                  className="authConfirm__link"
                  onClick={() => navigate('/login')}
                >
                  Back to login
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="authConfirm__button"
                  onClick={() => navigate('/login')}
                >
                  Log in
                </button>
                {kind === 'signup' && (
                  <button
                    type="button"
                    className="authConfirm__link"
                    onClick={() => navigate('/select')}
                  >
                    Sign up again
                  </button>
                )}
              </>
            )}
          </Fold>
        </div>
      </div>
    </>
  );
};

export default AuthConfirm;
