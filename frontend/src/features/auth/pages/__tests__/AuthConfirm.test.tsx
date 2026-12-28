import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const supabase = vi.hoisted(() => ({ auth: { verifyOtp: vi.fn() } }));
vi.mock('@/lib/supabaseClient', () => ({ supabase }));
vi.mock('@features/auth/components/GradientBackGroundWrapper', () => ({ default: () => null }));
const api = vi.hoisted(() => ({ createUser: vi.fn() }));
const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api,
  apiRequest,
}));

import { ApiError } from '@/lib/api';
import AuthConfirm from '../AuthConfirm';

const SAM = {
  id: 'u1',
  email: 'sam.rivera@ucsc.edu',
  user_metadata: { role: 'instructor' },
  app_metadata: { provider: 'email' },
};

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/auth/confirm" element={<AuthConfirm />} />
        <Route path="/app/home" element={<p>the app home</p>} />
        <Route path="/reset-password" element={<p>the reset form</p>} />
        <Route path="/complete-profile" element={<p>the profile step</p>} />
        <Route path="/oauth/consent" element={<p>consent page</p>} />
        <Route path="/elsewhere" element={<p>somewhere else</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  supabase.auth.verifyOtp.mockResolvedValue({ data: {}, error: null });
  api.createUser.mockResolvedValue({ message: '', email: SAM.email, role: 'instructor' });
  apiRequest.mockResolvedValue({ first_name: 'Sam', last_name: 'Rivera' });
});

describe('AuthConfirm', () => {
  it('verifies a confirmed email change and lands in the app', async () => {
    renderAt('/auth/confirm?token_hash=abc&type=email_change');

    expect(await screen.findByText('the app home')).toBeInTheDocument();
    expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type: 'email_change' });
    expect(api.createUser).not.toHaveBeenCalled();
  });

  it('still sends a password recovery link to the reset form', async () => {
    renderAt('/auth/confirm?token_hash=abc&type=recovery');

    expect(await screen.findByText('the reset form')).toBeInTheDocument();
    expect(api.createUser).not.toHaveBeenCalled();
  });

  it('sends a link of another type to the app, not the reset form', async () => {
    renderAt('/auth/confirm?token_hash=abc&type=magiclink');

    expect(await screen.findByText('the app home')).toBeInTheDocument();
  });

  it('follows next for a recovery link', async () => {
    renderAt('/auth/confirm?token_hash=abc&type=recovery&next=/elsewhere');

    expect(await screen.findByText('somewhere else')).toBeInTheDocument();
  });

  it("shows Supabase's error and offers a new reset link for a refused recovery link", async () => {
    supabase.auth.verifyOtp.mockResolvedValue({ data: {}, error: { message: 'Token has expired' } });

    renderAt('/auth/confirm?token_hash=abc&type=recovery');

    expect(await screen.findByRole('alert')).toHaveTextContent('Token has expired');
    expect(screen.getByRole('button', { name: 'Request a new reset link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to login' })).toBeInTheDocument();
  });

  it('offers to log in, not a reset link, for a refused email change link', async () => {
    supabase.auth.verifyOtp.mockResolvedValue({ data: {}, error: { message: 'Token has expired' } });

    renderAt('/auth/confirm?token_hash=abc&type=email_change');

    expect(await screen.findByRole('alert')).toHaveTextContent('Token has expired');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request a new reset link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign up again' })).not.toBeInTheDocument();
  });
});

describe('AuthConfirm — a sign-up confirmation', () => {
  it.each(['email', 'signup'])(
    'type=%s provisions the profile and sends a nameless account to the profile step',
    async (type) => {
      supabase.auth.verifyOtp.mockResolvedValue({ data: { user: SAM, session: null }, error: null });
      apiRequest.mockResolvedValue({ first_name: '', last_name: null });

      renderAt(`/auth/confirm?token_hash=abc&type=${type}`);

      expect(await screen.findByText('the profile step')).toBeInTheDocument();
      expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type });
      expect(api.createUser).toHaveBeenCalledWith({
        userId: 'u1',
        email: 'sam.rivera@ucsc.edu',
        userType: 'instructor',
      });
      expect(apiRequest).toHaveBeenCalledWith('/api/profiles/me');
    },
  );

  it('ignores next and treats a 409 from create-user as done', async () => {
    supabase.auth.verifyOtp.mockResolvedValue({
      data: { user: { ...SAM, user_metadata: {} }, session: null },
      error: null,
    });
    api.createUser.mockRejectedValue(new ApiError(409, 'Profile already exists for this user', ''));

    renderAt('/auth/confirm?token_hash=abc&type=email&next=/elsewhere');

    expect(await screen.findByText('the app home')).toBeInTheDocument();
    expect(api.createUser).toHaveBeenCalledWith({
      userId: 'u1',
      email: 'sam.rivera@ucsc.edu',
      userType: 'student',
    });
  });

  it('goes back to the saved return path once the profile has a name', async () => {
    sessionStorage.setItem('gt:returnTo', '/oauth/consent?authorization_id=auth-1');
    supabase.auth.verifyOtp.mockResolvedValue({ data: { user: SAM, session: null }, error: null });

    renderAt('/auth/confirm?token_hash=abc&type=email');

    expect(await screen.findByText('consent page')).toBeInTheDocument();
  });

  it('offers to log in or sign up again, not a reset link, for a refused link', async () => {
    supabase.auth.verifyOtp.mockResolvedValue({ data: {}, error: { message: 'Token has expired' } });

    renderAt('/auth/confirm?token_hash=abc&type=email');

    expect(await screen.findByRole('alert')).toHaveTextContent('This link is invalid or has expired.');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign up again' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request a new reset link' })).not.toBeInTheDocument();
    expect(api.createUser).not.toHaveBeenCalled();
  });
});

describe('AuthConfirm, with animations', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());

  it('confirms with a drawn check in place of its line, and goes on without waiting for it', async () => {
    const profile = deferred<object>();
    supabase.auth.verifyOtp.mockResolvedValue({ data: { user: SAM, session: null }, error: null });
    apiRequest.mockReturnValue(profile.promise);
    renderAt('/auth/confirm?token_hash=abc&type=email');

    const line = (await screen.findByText('Success! Redirecting…')).closest('p');
    expect(line?.querySelector('.gt-drawn-check--draws')).not.toBeNull();
    expect(line?.querySelector('.gt-swap__layer--out')).toHaveTextContent('Confirming your link…');

    await act(async () => profile.resolve({ first_name: 'Sam', last_name: 'Rivera' }));
    expect(await screen.findByText('the app home')).toBeInTheDocument();
  });

  it('folds in why an expired link was refused, with what to do next', async () => {
    supabase.auth.verifyOtp.mockResolvedValue({ data: {}, error: { message: 'Token has expired' } });
    renderAt('/auth/confirm?token_hash=abc&type=recovery');

    const fold = (await screen.findByRole('alert')).closest('.gt-fold');
    expect(fold).toHaveAttribute('data-folding');
    expect(fold).toContainElement(screen.getByRole('button', { name: 'Request a new reset link' }));
    await motion.finish();
    expect(screen.queryByText('Confirming your link…')).not.toBeInTheDocument();
  });
});
