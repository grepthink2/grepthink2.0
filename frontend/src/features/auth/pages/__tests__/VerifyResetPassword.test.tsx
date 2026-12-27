import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@features/auth/components/GradientBackGroundWrapper', () => ({ default: () => null }));

import VerifyResetPassword from '../VerifyResetPassword';

function renderWith(state?: { email: string }) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/verify-reset-password', state }]}>
      <Routes>
        <Route path="/verify-reset-password" element={<VerifyResetPassword />} />
        <Route path="/forgot-password" element={<p>the forgot password form</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('VerifyResetPassword', () => {
  it('names the address the link went to', () => {
    renderWith({ email: 'ann@ucsc.edu' });
    expect(
      screen.getByText('We sent a password reset link to ann@ucsc.edu. Open the link to continue.'),
    ).toBeInTheDocument();
  });

  it('goes back to ask for an address when it has none', async () => {
    renderWith();
    expect(await screen.findByText('the forgot password form')).toBeInTheDocument();
  });
});
