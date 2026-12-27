/** `/complete-profile`: asks for a name only when the profile has none, and lets everyone else through. */
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabase = vi.hoisted(() => ({ auth: { getSession: vi.fn() } }));
const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ supabase }));
vi.mock('@/lib/api', () => ({ apiRequest, api: {} }));
vi.mock('@/lib/institutions', () => ({ useInstitutions: () => [] }));
vi.mock('@features/auth/components/GradientBackGroundWrapper', () => ({ default: () => null }));

import CompleteProfile from '../CompleteProfile';

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/complete-profile']}>
      <Routes>
        <Route path="/complete-profile" element={<CompleteProfile />} />
        <Route path="/login" element={<p>the login page</p>} />
        <Route path="/app/home" element={<p>the app home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const form = () => screen.findByRole('heading', { name: 'Complete Your Profile' });

beforeEach(() => {
  vi.resetAllMocks();
  supabase.auth.getSession.mockResolvedValue({
    data: { session: { user: { id: 'u1', email: 'ann@gmail.com' } } },
  });
});

describe('CompleteProfile', () => {
  it('sends someone who is not signed in to the login page', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    renderPage();
    expect(await screen.findByText('the login page')).toBeInTheDocument();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('sends a profile with both names into the app', async () => {
    apiRequest.mockResolvedValue({ first_name: 'Ann', last_name: 'Lee', role: 'student' });
    renderPage();
    expect(await screen.findByText('the app home')).toBeInTheDocument();
    expect(apiRequest).toHaveBeenCalledExactlyOnceWith('/api/profiles/me');
  });

  it('lets someone into the app when their profile cannot be read', async () => {
    apiRequest.mockRejectedValue(new Error('Failed to fetch'));
    renderPage();
    expect(await screen.findByText('the app home')).toBeInTheDocument();
  });

  it('asks a student with a blank last name for their name and roster email', async () => {
    apiRequest.mockResolvedValue({ first_name: 'Ann', last_name: '  ', role: 'student' });
    renderPage();
    expect(await form()).toBeInTheDocument();
    expect(screen.getByLabelText('Last Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Roster school email')).toBeInTheDocument();
  });

  it('asks an instructor with a blank last name for their name alone', async () => {
    apiRequest.mockResolvedValue({ first_name: 'Sam', last_name: '  ', role: 'instructor' });
    renderPage();
    expect(await form()).toBeInTheDocument();
    expect(screen.getByLabelText('Last Name')).toBeInTheDocument();
    expect(screen.queryByLabelText(/school email/i)).not.toBeInTheDocument();
  });
});
