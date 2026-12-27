import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiInstitution } from '@/lib/api';

const IST: ApiInstitution = { id: 'ist', name: 'İstinye University', slug: 'istinye', email_domains: ['istinye.edu.tr'], timezone: 'Europe/Istanbul' };

const signUp = vi.hoisted(() => vi.fn());
const resend = vi.hoisted(() => vi.fn());
const signInWithOAuth = vi.hoisted(() => vi.fn());
const fetchInstitutions = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({
  supabase: { auth: { signUp, resend, signInWithOAuth } },
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ getToken: vi.fn() }) }));
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api: { checkEmail: vi.fn(), createUser: vi.fn() },
}));
vi.mock('@/lib/institutions', () => ({ fetchInstitutions }));

import { api, ApiError } from '@/lib/api';
import SignUp from '../SignUp';

const onAccountCreated = vi.fn();

function renderSignUp() {
  render(
    <MemoryRouter>
      <SignUp userType="student" onAccountCreated={onAccountCreated} />
    </MemoryRouter>,
  );
}

async function fillIn(
  email: string,
  user = userEvent.setup(),
  password = 'long-enough-1',
  confirmation = password,
) {
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.type(screen.getByLabelText('Confirm Password'), confirmation);
}

async function signUpWith(email: string) {
  const user = userEvent.setup();
  await fillIn(email, user);
  await user.click(screen.getByRole('button', { name: 'Create Account' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: { access_token: 'token' } }, error: null });
  vi.mocked(api.checkEmail).mockResolvedValue({ available: true });
  vi.mocked(api.createUser).mockResolvedValue({ message: '', email: '', role: 'student' });
});

describe('SignUp — school email check', () => {
  it('asks for the schools list as soon as the form opens', () => {
    fetchInstitutions.mockReturnValue(new Promise(() => {}));
    renderSignUp();
    expect(fetchInstitutions).toHaveBeenCalledTimes(1);
  });

  it('checks a .edu address without waiting for the schools list', async () => {
    fetchInstitutions.mockReturnValue(new Promise(() => {})); // never answers
    renderSignUp();
    await signUpWith('ann@ucsc.edu');
    await waitFor(() => expect(onAccountCreated).toHaveBeenCalledWith('ann@ucsc.edu'));
    expect(api.checkEmail).toHaveBeenCalledWith('ann@ucsc.edu');
  });

  it('checks an address at a school the list names', async () => {
    fetchInstitutions.mockResolvedValue([IST]);
    renderSignUp();
    await signUpWith('ann@stu.istinye.edu.tr');
    await waitFor(() => expect(onAccountCreated).toHaveBeenCalled());
    expect(api.checkEmail).toHaveBeenCalledWith('ann@stu.istinye.edu.tr');
  });

  it('still signs up when the schools list could not load', async () => {
    fetchInstitutions.mockResolvedValue(null);
    renderSignUp();
    await signUpWith('ann@gmail.com');
    await waitFor(() => expect(onAccountCreated).toHaveBeenCalledWith('ann@gmail.com'));
    expect(api.checkEmail).not.toHaveBeenCalled();
    expect(signUp).toHaveBeenCalledTimes(1);
  });

  it('waits about three seconds for a schools list that does not answer, then lets the backend decide', async () => {
    fetchInstitutions.mockReturnValue(new Promise(() => {})); // never answers
    renderSignUp();
    await fillIn('ann@gmail.com');
    vi.useFakeTimers();
    try {
      // fireEvent, not user-event: Testing Library's async wrapper around user-event waits on a
      // setTimeout that it only advances for Jest's fake timers, so under Vitest's it never ends.
      fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

      await act(() => vi.advanceTimersByTimeAsync(2_900));
      expect(signUp).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Creating Account...' })).toBeDisabled();

      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(signUp).toHaveBeenCalledTimes(1);
      expect(api.checkEmail).not.toHaveBeenCalled();
      expect(onAccountCreated).toHaveBeenCalledWith('ann@gmail.com');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('SignUp — email confirmation', () => {
  const redirect = () => `${window.location.origin}/auth/callback?source=signup`;

  beforeEach(() => {
    fetchInstitutions.mockResolvedValue([]);
    resend.mockResolvedValue({ data: {}, error: null });
  });

  it('with confirmation off, creates the profile and goes on to the details step', async () => {
    renderSignUp();
    await signUpWith('ann@gmail.com');

    await waitFor(() => expect(onAccountCreated).toHaveBeenCalledWith('ann@gmail.com'));
    expect(api.createUser).toHaveBeenCalledWith({
      userId: 'u1',
      email: 'ann@gmail.com',
      userType: 'student',
    });
    expect(signUp).toHaveBeenCalledWith({
      email: 'ann@gmail.com',
      password: 'long-enough-1',
      options: { emailRedirectTo: redirect(), data: { role: 'student' } },
    });
    expect(screen.queryByText('Check your email')).not.toBeInTheDocument();
  });

  it('treats a profile the sign-up trigger already made as created', async () => {
    vi.mocked(api.createUser).mockRejectedValue(
      new ApiError(409, 'Profile already exists for this user', ''),
    );
    renderSignUp();
    await signUpWith('ann@gmail.com');

    await waitFor(() => expect(onAccountCreated).toHaveBeenCalledWith('ann@gmail.com'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['a token and body that disagree', new ApiError(403, 'Email mismatch between Token and Body', '')],
    [
      'a school email another account holds',
      new ApiError(409, 'This school email is already linked to another account.', ''),
    ],
    ['a server failure', new ApiError(500, 'Failed to create profile', '')],
  ])('stops and shows why when create-user refuses for %s', async (_case, refusal) => {
    vi.mocked(api.createUser).mockRejectedValue(refusal);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderSignUp();
    await signUpWith('ann@gmail.com');

    expect(await screen.findByRole('alert')).toHaveTextContent(refusal.message);
    expect(onAccountCreated).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Create Account' })).toBeEnabled();
  });

  it.each([
    ['a new account', { id: 'u1', identities: [{ id: 'i1' }] }],
    ['an address that already has an account', { id: 'u1', identities: [] }],
  ])('with confirmation on, shows the check-your-email panel for %s', async (_case, user) => {
    signUp.mockResolvedValue({ data: { user, session: null }, error: null });
    renderSignUp();
    await signUpWith('ann@gmail.com');

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText('ann@gmail.com')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.createUser).not.toHaveBeenCalled();
    expect(onAccountCreated).not.toHaveBeenCalled();
  });

  it('resends the link, then waits 60 seconds before it can again', async () => {
    signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null });
    renderSignUp();
    await signUpWith('ann@gmail.com');
    await screen.findByRole('heading', { name: 'Check your email' });

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Resend the link' }));
      await act(() => vi.advanceTimersByTimeAsync(0));

      expect(resend).toHaveBeenCalledWith({
        type: 'signup',
        email: 'ann@gmail.com',
        options: { emailRedirectTo: redirect() },
      });
      expect(screen.getByRole('button', { name: 'Resend in 60 s' })).toBeDisabled();
      expect(screen.getByRole('status')).toHaveTextContent(
        'Confirmation link sent. You can resend in 60 seconds.',
      );

      await act(() => vi.advanceTimersByTimeAsync(18_000));
      expect(screen.getByRole('button', { name: 'Resend in 42 s' })).toBeDisabled();

      await act(() => vi.advanceTimersByTimeAsync(42_000));
      expect(screen.getByRole('button', { name: 'Resend the link' })).toBeEnabled();
      expect(screen.getByRole('status')).toHaveTextContent('You can resend the link now.');
      expect(resend).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows why a resend failed in the panel', async () => {
    signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null });
    resend.mockResolvedValue({ data: {}, error: { message: 'Email rate limit exceeded' } });
    const user = userEvent.setup();
    renderSignUp();
    await signUpWith('ann@gmail.com');

    await user.click(await screen.findByRole('button', { name: 'Resend the link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email rate limit exceeded');
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('starts over with an empty form', async () => {
    signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null });
    const user = userEvent.setup();
    renderSignUp();
    await signUpWith('ann@gmail.com');

    await user.click(await screen.findByRole('button', { name: 'Wrong address? Start over' }));

    expect(screen.getByLabelText('Email')).toHaveValue('');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Confirm Password')).toHaveValue('');
  });
});

describe('SignUp — refused before an account is made', () => {
  beforeEach(() => {
    fetchInstitutions.mockResolvedValue([]);
  });

  it.each([
    ['two passwords that differ', 'long-enough-1', 'long-enough-2', 'Passwords do not match'],
    ['seven characters', 'seven-7', 'seven-7', 'Password must be at least 8 characters'],
  ])('%s', async (_case, password, confirmation, said) => {
    const user = userEvent.setup();
    renderSignUp();
    await fillIn('ann@ucsc.edu', user, password, confirmation);
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(said);
    expect(signUp).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Create Account' })).toBeEnabled();
  });

  it('a school email another account holds', async () => {
    vi.mocked(api.checkEmail).mockResolvedValue({ available: false });
    renderSignUp();
    await signUpWith('ann@ucsc.edu');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This school email is already linked to another account.',
    );
    expect(signUp).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Create Account' })).toBeEnabled();
  });
});

describe('SignUp — Google', () => {
  const pressGoogle = () =>
    userEvent.setup().click(screen.getByRole('button', { name: /Sign Up with Google/ }));

  beforeEach(() => {
    fetchInstitutions.mockResolvedValue([]);
  });

  it('comes back marked as a sign-up, so a new account can choose its role', async () => {
    signInWithOAuth.mockResolvedValue({ data: {}, error: null });
    renderSignUp();
    await pressGoogle();

    expect(signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback?source=signup` },
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says so when Google sign-up fails', async () => {
    signInWithOAuth.mockResolvedValue({ data: {}, error: new Error('provider is not enabled') });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderSignUp();
    await pressGoogle();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Google sign up failed. Please try again.',
    );
  });
});
