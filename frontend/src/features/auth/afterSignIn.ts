/**
 * Where a person goes once they hold a session: shared by AuthCallback (Google, and a PKCE
 * confirmation link) and AuthConfirm (a `token_hash` confirmation link, in any browser).
 * AuthCallback is in the entry chunk and loads this module with `import()`, so keep it out of
 * every static import of the entry chunk.
 */
import type { User } from '@supabase/supabase-js';
import { api, apiRequest, ApiError, type ApiProfile } from '@/lib/api';
import { takeReturnTo } from '@/lib/returnTo';

/**
 * `/complete-profile` while the profile has no first or last name, else the remembered return
 * path or `/app/home`. A profile that cannot be read lets the person into the app.
 */
export async function pathAfterSignIn(): Promise<string> {
  try {
    const profile = await apiRequest<ApiProfile>('/api/profiles/me');
    if (!profile.first_name?.trim() || !profile.last_name?.trim()) return '/complete-profile';
  } catch {
    // The app shows the backend's state; the profile reminder still asks for the name.
  }
  return takeReturnTo() ?? '/app/home';
}

/**
 * A password sign-up whose email was just confirmed: provision the profile as SignUp does with
 * confirmation off (create-user writes `edu_email` for a school login email, also when the
 * sign-up trigger already made the row, and then answers 409), then route as any sign-in.
 */
export async function pathAfterConfirmedSignUp(user: User): Promise<string> {
  const email = user.email;
  if (email) {
    const role: unknown = user.user_metadata?.role;
    try {
      await api.createUser({
        userId: user.id,
        email,
        userType: role === 'instructor' ? 'instructor' : 'student',
      });
    } catch (err) {
      // 409: the profile already exists, which is the usual answer here.
      if (!(err instanceof ApiError && err.status === 409)) {
        console.error('[afterSignIn] create-user failed after email confirmation', err);
      }
    }
  }
  return pathAfterSignIn();
}

/**
 * Where AuthCallback sends a fresh session: a path, or `{ loginError }` to go back to `/login`.
 * `source` is the page that started the flow (`signup` or `login`).
 *
 * - A password sign-up's confirmation link (`source=signup`, provider `email`): as AuthConfirm.
 * - A Google account without a role: `/select` from sign-up; from login, refused, since they must
 *   sign up first and choose a role.
 * - Otherwise `pathAfterSignIn`. A backend that cannot be reached sends them to the app.
 */
export async function pathAfterCallback(
  user: User,
  source: string | null,
): Promise<string | { loginError: string }> {
  if (source === 'signup' && user.app_metadata?.provider === 'email') {
    return pathAfterConfirmedSignUp(user);
  }
  try {
    const me = await api.loginCheck();
    if (!me.role) {
      return source === 'login'
        ? { loginError: 'No account found for this Google address. Please sign up first and choose a role.' }
        : '/select';
    }
  } catch (err) {
    console.error('[AuthCallback] loginCheck failed:', err);
    return '/app/home';
  }
  return pathAfterSignIn();
}
