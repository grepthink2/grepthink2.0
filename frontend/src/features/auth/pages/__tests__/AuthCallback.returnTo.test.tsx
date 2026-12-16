import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseAuth = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  getSession: vi.fn(),
}));
vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth: supabaseAuth } }));
const api = vi.hoisted(() => ({ loginCheck: vi.fn(), createUser: vi.fn() }));
const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api,
  apiRequest,
}));

import { ApiError } from '@/lib/api';
import AuthCallback from '../AuthCallback';

const GOOGLE_USER = { id: 'u1', email: 'ana@gmail.com', app_metadata: { provider: 'google' }, user_metadata: {} };
const PASSWORD_USER = {
  id: 'u2',
  email: 'sam.rivera@ucsc.edu',
  app_metadata: { provider: 'email' },
  user_metadata: { role: 'student' },
};

function renderCallback(url = '/auth/callback?source=login') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/app/home" element={<p>home</p>} />
        <Route path="/oauth/consent" element={<p>consent page</p>} />
        <Route path="/complete-profile" element={<p>profile step</p>} />
        <Route path="/select" element={<p>role chooser</p>} />
        <Route path="/login" element={<p>login page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function sessionFor(user: object) {
  supabaseAuth.getSession.mockResolvedValue({ data: { session: { user } } });
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  sessionFor(GOOGLE_USER);
  api.loginCheck.mockResolvedValue({ role: 'student' });
  api.createUser.mockResolvedValue({ message: '', email: '', role: 'student' });
  apiRequest.mockResolvedValue({ first_name: 'Ana', last_name: 'Lee' });
});

describe('AuthCallback after a password sign-up confirms its email', () => {
  // AuthCallback reads `source` from the browser's URL, not the router's.
  beforeEach(() => {
    window.history.replaceState({}, '', '/auth/callback?source=signup&code=abc');
    sessionFor(PASSWORD_USER);
  });

  it('provisions the profile through create-user, then sends a nameless account to the profile step', async () => {
    apiRequest.mockResolvedValue({ first_name: null, last_name: null });

    renderCallback('/auth/callback?source=signup&code=abc');

    expect(await screen.findByText('profile step')).toBeInTheDocument();
    expect(api.createUser).toHaveBeenCalledWith({
      userId: 'u2',
      email: 'sam.rivera@ucsc.edu',
      userType: 'student',
    });
    expect(api.loginCheck).not.toHaveBeenCalled();
  });

  it('treats a 409 from create-user as done', async () => {
    api.createUser.mockRejectedValue(new ApiError(409, 'Profile already exists for this user', ''));

    renderCallback('/auth/callback?source=signup&code=abc');

    expect(await screen.findByText('home')).toBeInTheDocument();
  });
});

describe('AuthCallback after a Google sign-up', () => {
  it('sends a new Google account to the role chooser without calling create-user', async () => {
    window.history.replaceState({}, '', '/auth/callback?source=signup&code=abc');
    api.loginCheck.mockResolvedValue({ role: null });

    renderCallback('/auth/callback?source=signup&code=abc');

    expect(await screen.findByText('role chooser')).toBeInTheDocument();
    expect(api.createUser).not.toHaveBeenCalled();
  });

  it('sends a Google account without a role back to log in when it came from the login page', async () => {
    window.history.replaceState({}, '', '/auth/callback?source=login&code=abc');
    api.loginCheck.mockResolvedValue({ role: null });

    renderCallback();

    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(api.createUser).not.toHaveBeenCalled();
  });

  it('lets a signed-in account into the app when the backend cannot be reached', async () => {
    api.loginCheck.mockRejectedValue(new Error('offline'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});

    renderCallback();

    expect(await screen.findByText('home')).toBeInTheDocument();
    quiet.mockRestore();
  });
});

describe('AuthCallback after Google sign-in', () => {
  it('goes back to the consent page that sent the student to log in', async () => {
    sessionStorage.setItem('gt:returnTo', '/oauth/consent?authorization_id=auth-1');

    renderCallback();

    expect(await screen.findByText('consent page')).toBeInTheDocument();
    expect(sessionStorage.getItem('gt:returnTo')).toBeNull();
  });

  it('goes home otherwise', async () => {
    renderCallback();

    expect(await screen.findByText('home')).toBeInTheDocument();
  });

  it('goes home when the stored path is not the consent page', async () => {
    sessionStorage.setItem('gt:returnTo', '/app/settings');

    renderCallback();

    expect(await screen.findByText('home')).toBeInTheDocument();
  });
});
