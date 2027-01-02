/** The two sign-up addresses: each creates its own kind of account, then asks for that person's details. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabase = vi.hoisted(() => ({ auth: { signUp: vi.fn() } }));
const api = vi.hoisted(() => ({ checkEmail: vi.fn(), createUser: vi.fn() }));
vi.mock('@/lib/supabaseClient', () => ({ supabase }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ getToken: vi.fn() }) }));
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  api,
}));
vi.mock('@/lib/institutions', () => ({
  fetchInstitutions: () => Promise.resolve([]),
  useInstitutions: () => [],
}));
vi.mock('@features/auth/components/GradientBackGroundWrapper', () => ({ default: () => null }));

import SignUpOrchestrator from '../SignUpOrchestrator';

async function signUpAt(path: string, email: string) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={<SignUpOrchestrator />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.queryByRole('heading', { name: 'Complete Your Profile' })).not.toBeInTheDocument();
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), 'eight-88');
  await user.type(screen.getByLabelText('Confirm Password'), 'eight-88');
  await user.click(screen.getByRole('button', { name: 'Create Account' }));
  await screen.findByRole('heading', { name: 'Complete Your Profile' });
}

const accountRole = () => supabase.auth.signUp.mock.calls.map(([account]) => account.options.data);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  supabase.auth.signUp.mockResolvedValue({
    data: { user: { id: 'u7' }, session: { access_token: 'token' } },
    error: null,
  });
  api.checkEmail.mockResolvedValue({ available: true });
  api.createUser.mockResolvedValue({ message: '', email: '', role: '' });
});

describe('SignUpOrchestrator', () => {
  it('/studentsignup creates a student, then asks for the details of that address', async () => {
    await signUpAt('/studentsignup', 'ann@ucsc.edu');

    expect(accountRole()).toEqual([{ role: 'student' }]);
    expect(api.createUser).toHaveBeenCalledExactlyOnceWith({
      userId: 'u7',
      email: 'ann@ucsc.edu',
      userType: 'student',
    });
    expect(screen.getByLabelText('School email')).toHaveValue('ann@ucsc.edu');
    // The button just pressed is at the foot of a form taller than a small phone.
    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);
  });

  it('/instructorsignup creates an instructor, who is not asked for a roster email', async () => {
    await signUpAt('/instructorsignup', 'sam@gmail.com');

    expect(accountRole()).toEqual([{ role: 'instructor' }]);
    expect(api.createUser).toHaveBeenCalledExactlyOnceWith({
      userId: 'u7',
      email: 'sam@gmail.com',
      userType: 'instructor',
    });
    expect(screen.queryByLabelText(/school email/i)).not.toBeInTheDocument();
  });
});
