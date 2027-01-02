/** The reset form: open only with the session a reset link gives, and signed out again once saved. */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

type AuthListener = (event: string, session: object | null) => void;

const supabase = vi.hoisted(() => ({
  auth: { getSession: vi.fn(), onAuthStateChange: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() },
}));
vi.mock('@/lib/supabaseClient', () => ({ supabase }));
vi.mock('@features/auth/components/GradientBackGroundWrapper', () => ({ default: () => null }));

import ResetPassword from '../ResetPassword';

const SESSION = { access_token: 'recovery-token' };
const NO_SESSION = 'No reset session found. Please open the reset link from your email.';
const unsubscribe = vi.fn();

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/reset-password']}>
      <Routes>
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/login" element={<p>the login page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const submit = () => screen.getByRole('button', { name: 'Reset Password' });

async function enter(password: string, confirmation: string) {
  const user = userEvent.setup();
  await waitFor(() => expect(submit()).toBeEnabled());
  await user.type(screen.getByLabelText('New Password'), password);
  await user.type(screen.getByLabelText('Confirm Password'), confirmation);
  await user.click(submit());
}

beforeEach(() => {
  vi.resetAllMocks();
  supabase.auth.getSession.mockResolvedValue({ data: { session: SESSION } });
  supabase.auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
  supabase.auth.updateUser.mockResolvedValue({ data: {}, error: null });
  supabase.auth.signOut.mockResolvedValue({ error: null });
});

describe('ResetPassword', () => {
  it('stays closed without a session, and opens when the reset link brings one', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    renderPage();

    expect(await screen.findByText(NO_SESSION)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    expect(screen.getByLabelText('New Password')).toBeDisabled();

    const [listener] = supabase.auth.onAuthStateChange.mock.calls[0] as [AuthListener];
    act(() => listener('PASSWORD_RECOVERY', SESSION));

    expect(submit()).toBeEnabled();
    expect(screen.getByLabelText('New Password')).toBeEnabled();
    expect(screen.queryByText(NO_SESSION)).not.toBeInTheDocument();
  });

  it('says so when the link cannot be checked, and still opens when a session comes', async () => {
    supabase.auth.getSession.mockRejectedValue(new Error('Failed to fetch'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't check your reset link. Reload the page, or open the link from your email again.",
    );
    expect(screen.queryByText('Checking reset link...')).not.toBeInTheDocument();
    expect(submit()).toBeDisabled();

    const [listener] = supabase.auth.onAuthStateChange.mock.calls[0] as [AuthListener];
    act(() => listener('PASSWORD_RECOVERY', SESSION));
    expect(submit()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sends nothing while the two passwords differ, and saves once they are the same', async () => {
    renderPage();
    await enter('correct-horse-1', 'correct-horse-2');

    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(supabase.auth.updateUser).not.toHaveBeenCalled();
    expect(supabase.auth.signOut).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Confirm Password'), '{Backspace}1');
    expect(screen.queryByText('Passwords do not match')).not.toBeInTheDocument();
    await userEvent.click(submit());
    expect(supabase.auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password: 'correct-horse-1' });
  });

  it('leads back to the login page from a link that no longer works', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    renderPage();
    await screen.findByText(NO_SESSION);
    await userEvent.click(screen.getByRole('button', { name: 'Return to Login' }));
    expect(screen.getByText('the login page')).toBeInTheDocument();
  });

  it('saves the password, then signs out, then goes to the login page', async () => {
    const update = deferred<{ data: object; error: null }>();
    const signOut = deferred<{ error: null }>();
    supabase.auth.updateUser.mockReturnValue(update.promise);
    supabase.auth.signOut.mockReturnValue(signOut.promise);
    renderPage();
    await enter('correct-horse-1', 'correct-horse-1');

    expect(supabase.auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password: 'correct-horse-1' });
    expect(supabase.auth.signOut).not.toHaveBeenCalled();

    await act(async () => update.resolve({ data: {}, error: null }));
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('the login page')).not.toBeInTheDocument();

    await act(async () => signOut.resolve({ error: null }));
    expect(screen.getByText('the login page')).toBeInTheDocument();
  });

  it('shows why a password was refused, and stays signed in on the form', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    supabase.auth.updateUser.mockResolvedValue({
      data: {},
      error: new Error('New password should be different from the old password.'),
    });
    renderPage();
    await enter('correct-horse-1', 'correct-horse-1');

    expect(
      await screen.findByText('New password should be different from the old password.'),
    ).toBeInTheDocument();
    expect(submit()).toBeEnabled();
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('shows and hides both passwords together', async () => {
    const user = userEvent.setup();
    renderPage();
    const boxes = [screen.getByLabelText('New Password'), screen.getByLabelText('Confirm Password')];
    for (const box of boxes) expect(box).toHaveAttribute('type', 'password');

    await user.click(screen.getAllByRole('button', { name: 'Show password' })[0]);
    for (const box of boxes) expect(box).toHaveAttribute('type', 'text');

    await user.click(screen.getAllByRole('button', { name: 'Show password', pressed: true })[1]);
    for (const box of boxes) expect(box).toHaveAttribute('type', 'password');
  });

  it('stops listening for sign-ins when the page is left', async () => {
    const { unmount } = renderPage();
    await waitFor(() => expect(submit()).toBeEnabled());
    expect(unsubscribe).not.toHaveBeenCalled();

    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('announces a second mismatch in a row, though it says the same', async () => {
    renderPage();
    await enter('correct-horse-1', 'correct-horse-2');
    const first = await screen.findByRole('alert');
    await userEvent.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match');
    expect(screen.getByRole('alert')).not.toBe(first);
  });

  it('folds from checking an expired link to saying so', async () => {
    const motion = stubMotion();
    try {
      supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
      renderPage();
      const checking = screen.getByText('Checking reset link...');
      expect(checking.closest('.gt-fold')).not.toHaveAttribute('data-folding');

      expect(await screen.findByRole('alert')).toHaveTextContent(NO_SESSION);
      expect(screen.getByRole('alert').closest('.gt-fold')).toHaveAttribute('data-folding');
      expect(checking.closest('[inert]')).not.toBeNull();
      await motion.finish();
      expect(checking).not.toBeInTheDocument();
    } finally {
      motion.restore();
    }
  });
});
