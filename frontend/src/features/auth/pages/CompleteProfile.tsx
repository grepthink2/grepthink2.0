/**
 * Standalone profile-completion step (`/complete-profile`).
 *
 * The sign-up form's own name step (AccountDetails inside SignUpOrchestrator) only runs when
 * `signUp` returns a session. On every other way in, this page collects the name (and a
 * student's roster school email) before the app:
 *
 *   - `pathAfterSignIn` (`afterSignIn.ts`) sends a profile with no first or last name here.
 *     AuthConfirm runs it for a confirmed password sign-up (a `token_hash` link). AuthCallback
 *     runs it for every session that has a role: a confirmed password sign-up (a PKCE link), a
 *     Google sign-in, an email change.
 *   - RoleSelection sends a Google sign-up here once it has chosen a role.
 *
 * A profile that already has both names goes on to /app/home.
 *
 * The profile row itself already exists — Supabase's handle_new_user trigger
 * creates it at signup with the role from user_metadata (none for a Google
 * sign-up) — so AccountDetails only needs to PATCH the name/edu fields.
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { apiRequest, type ApiProfile } from '@/lib/api';
import AccountDetails from './AccountDetails';
import GradientBackgroundWrapper from '@features/auth/components/GradientBackGroundWrapper';

const CompleteProfile: React.FC = () => {
  const navigate = useNavigate();
  const [details, setDetails] = React.useState<{
    email: string;
    userType: 'instructor' | 'student';
  } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!session) {
        navigate('/login', { replace: true });
        return;
      }
      try {
        const profile = await apiRequest<ApiProfile>('/api/profiles/me');
        if (cancelled) return;
        // Already named — nothing to complete; send them into the app.
        if (profile.first_name?.trim() && profile.last_name?.trim()) {
          navigate('/app/home', { replace: true });
          return;
        }
        setDetails({
          email: session.user.email || profile.email || '',
          userType: profile.role === 'instructor' ? 'instructor' : 'student',
        });
      } catch {
        // Backend unreachable — let them into the app; the complete-profile
        // notification will still prompt them to fill in their details.
        if (!cancelled) navigate('/app/home', { replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  if (!details) {
    return (
      <>
        <GradientBackgroundWrapper />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '100vh',
          }}
        >
          Loading…
        </div>
      </>
    );
  }

  return (
    <>
      <GradientBackgroundWrapper />
      <AccountDetails email={details.email} userType={details.userType} />
    </>
  );
};

export default CompleteProfile;
