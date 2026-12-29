import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabase = vi.hoisted(() => ({ auth: { resetPasswordForEmail: vi.fn() } }));
vi.mock('@/lib/supabaseClient', () => ({ supabase }));
vi.mock('@features/auth/components/GradientBackGroundWrapper', () => ({ default: () => null }));
const api = vi.hoisted(() => ({ checkUserExists: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));

import ForgotPassword from '../ForgotPassword';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/forgot-password']}>
      <Routes>
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/verify-reset-password" element={<p>check your email</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function requestReset(email: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), email);
  await user.click(screen.getByRole('button', { name: 'Email Password Reset' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  supabase.auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
});

describe('ForgotPassword', () => {
  it('checks the address through the API client, then sends the reset email', async () => {
    api.checkUserExists.mockResolvedValue({ exists: true });
    renderPage();
    await requestReset('ann@ucsc.edu');

    expect(await screen.findByText('check your email')).toBeInTheDocument();
    expect(api.checkUserExists).toHaveBeenCalledWith('ann@ucsc.edu');
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith('ann@ucsc.edu', {
      redirectTo: `${window.location.origin}/auth/confirm`,
    });
  });

  it('says so and sends nothing when no account uses the address', async () => {
    api.checkUserExists.mockResolvedValue({ exists: false });
    renderPage();
    await requestReset('nobody@ucsc.edu');

    expect(await screen.findByText('No account found with that email address.')).toBeInTheDocument();
    expect(supabase.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('shows why when the check fails', async () => {
    api.checkUserExists.mockRejectedValue(new Error('Unable to verify email. Please try again.'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderPage();
    await requestReset('ann@ucsc.edu');

    expect(await screen.findByText('Unable to verify email. Please try again.')).toBeInTheDocument();
    expect(supabase.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('announces the same refusal again', async () => {
    api.checkUserExists.mockResolvedValue({ exists: false });
    renderPage();
    await requestReset('nobody@ucsc.edu');
    const first = await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Email Password Reset' }));
    const second = await screen.findByRole('alert');
    expect(second).toHaveTextContent('No account found with that email address.');
    expect(second).not.toBe(first);
  });
});
