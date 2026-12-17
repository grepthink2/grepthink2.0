/**
 * A saved profile is announced, so a page that shows it can ask for it again; a profile that
 * failed to load cannot be saved over.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROFILE_SAVED_EVENT } from '@/lib/profileSaved';

const session = vi.hoisted(() => ({
  user: { id: 'u1', email: 'ann@gmail.com', user_metadata: {} as Record<string, string> },
  canCreateClasses: false,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => session }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ classes: [] }) }));
vi.mock('@/lib/institutions', () => ({ useInstitutions: () => [] }));
vi.mock('@/lib/supabaseClient', () => ({ supabase: { storage: { from: vi.fn() } } }));
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), api: { checkEmail: vi.fn() } }));

import { apiRequest } from '@/lib/api';
import Settings from '../Settings';

const PROFILE = { id: 'u1', email: 'ann@gmail.com', role: 'student', first_name: 'Ann', last_name: 'Lee', edu_email: null };
const saved = vi.fn();

async function save(patch: () => Promise<unknown>) {
  vi.mocked(apiRequest).mockImplementation((endpoint: string, init?: RequestInit) => {
    if (endpoint === '/api/profiles/me' && !init?.method) return Promise.resolve(PROFILE);
    return patch();
  });
  const user = userEvent.setup();
  render(<Settings isOpen onClose={() => {}} />);
  const github = await screen.findByLabelText(/github/i);
  await waitFor(() => expect(screen.getByLabelText(/first name/i)).toHaveValue('Ann'));
  await user.type(github, 'annlee');
  await user.click(screen.getByRole('button', { name: /save/i }));
}

describe('Settings — a saved profile', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.addEventListener(PROFILE_SAVED_EVENT, saved);
  });
  afterEach(() => {
    window.removeEventListener(PROFILE_SAVED_EVENT, saved);
  });

  it('is announced once the save has reached the server', async () => {
    await save(() => Promise.resolve({}));
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  });

  it('is not announced when the save fails', async () => {
    await save(() => Promise.reject(new Error('Failed to save changes.')));
    expect(await screen.findByText('Failed to save changes.')).toBeInTheDocument();
    expect(saved).not.toHaveBeenCalled();
  });
});

describe('Settings — a profile that failed to load', () => {
  const STALE_METADATA = {
    first_name: 'Old',
    last_name: 'Name',
    image_url: 'https://example.test/old.png',
    linkedin: 'old-linkedin',
    github: 'old-github',
  };

  beforeEach(() => {
    vi.resetAllMocks();
    session.user.user_metadata = STALE_METADATA;
  });
  afterEach(() => {
    session.user.user_metadata = {};
  });

  const patches = () =>
    vi.mocked(apiRequest).mock.calls.filter(([endpoint, init]) => endpoint === '/api/profiles/me' && init?.method === 'PATCH');

  it('says so, keeps Save off and fills nothing from the sign-up details', async () => {
    vi.mocked(apiRequest).mockRejectedValue(new Error('Network error'));
    const user = userEvent.setup();
    render(<Settings isOpen onClose={() => {}} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load your profile");
    const saveButton = screen.getByRole('button', { name: /save changes/i });
    expect(saveButton).toBeDisabled();

    expect(screen.getByLabelText(/first name/i)).toHaveValue('');
    expect(screen.getByLabelText(/last name/i)).toHaveValue('');
    expect(screen.getByLabelText(/linkedin/i)).toHaveValue('');
    expect(screen.getByLabelText(/github/i)).toHaveValue('');
    expect(screen.queryByAltText('Profile avatar')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/first name/i), 'Ann');
    await user.click(saveButton);
    expect(patches()).toHaveLength(0);
  });

  it('keeps Save off while the profile is loading', async () => {
    vi.mocked(apiRequest).mockReturnValue(new Promise(() => {}));
    render(<Settings isOpen onClose={() => {}} />);
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
  });

  it('turns Save on once Try again loads the profile', async () => {
    vi.mocked(apiRequest).mockRejectedValueOnce(new Error('Network error'));
    const user = userEvent.setup();
    render(<Settings isOpen onClose={() => {}} />);
    await screen.findByRole('alert');

    vi.mocked(apiRequest).mockImplementation((endpoint: string, init?: RequestInit) => {
      if (endpoint === '/api/profiles/me' && !init?.method) return Promise.resolve(PROFILE);
      return Promise.resolve({});
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(screen.getByLabelText(/first name/i)).toHaveValue('Ann'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const saveButton = screen.getByRole('button', { name: /save changes/i });
    expect(saveButton).toBeEnabled();

    await user.click(saveButton);
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(JSON.parse(patches()[0][1]?.body as string)).toMatchObject({ first_name: 'Ann', github: '' });
  });
});
