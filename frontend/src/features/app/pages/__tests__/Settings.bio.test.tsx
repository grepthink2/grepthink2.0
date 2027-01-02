/** The bio and the location in Settings → Profile: for every account, and counted as the database counts them. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({
  user: { id: 'u1', email: 'ann@gmail.com', user_metadata: {} },
  canCreateClasses: false,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => session }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ classes: [] }) }));
vi.mock('@/lib/institutions', () => ({ useInstitutions: () => [] }));
vi.mock('@/lib/supabaseClient', () => ({ supabase: { storage: { from: vi.fn() } } }));
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), api: { checkEmail: vi.fn() } }));

import { apiRequest } from '@/lib/api';
import Settings from '../Settings';

const EMOJI = String.fromCodePoint(0x1f600);
const PROFILE = { id: 'u1', email: 'ann@gmail.com', role: 'student', first_name: 'Ann', last_name: 'Lee' };

const bioField = () => screen.getByRole('textbox', { name: 'Bio' });
const locationField = () => screen.getByRole('textbox', { name: 'Location' });
const save = () => screen.getByRole('button', { name: /save changes/i });
const sent = () =>
  vi.mocked(apiRequest).mock.calls
    .filter(([, init]) => init?.method === 'PATCH')
    .map(([, init]) => JSON.parse(init?.body as string) as Record<string, unknown>);

async function open(profile: Record<string, unknown> = {}) {
  vi.mocked(apiRequest).mockImplementation((_endpoint: string, init?: RequestInit) =>
    Promise.resolve(init?.method ? {} : { ...PROFILE, ...profile }),
  );
  render(<Settings isOpen onClose={() => {}} />);
  await waitFor(() => expect(screen.getByLabelText(/first name/i)).toHaveValue('Ann'));
  return userEvent.setup();
}

async function fill(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) {
  await user.clear(field);
  await user.click(field);
  await user.paste(text);
}

describe('Settings — bio and location', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    session.canCreateClasses = false;
  });

  it('shows what is saved, and sends both trimmed', async () => {
    const user = await open({ bio: 'I climb.\nI bake.', location: 'Santa Cruz' });
    expect(bioField()).toHaveValue('I climb.\nI bake.');
    expect(locationField()).toHaveValue('Santa Cruz');

    await fill(user, bioField(), '  I climb.\nI paint.  ');
    await fill(user, locationField(), ' Lisbon ');
    await user.click(save());
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({ bio: 'I climb.\nI paint.', location: 'Lisbon' });
  });

  it('is there for an instructor too, who has no links to fill in', async () => {
    session.canCreateClasses = true;
    const user = await open({ bio: null, location: null });
    expect(screen.queryByLabelText(/github/i)).toBeNull();
    await fill(user, bioField(), 'I teach.');
    await user.click(save());
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({ bio: 'I teach.', location: '' });
  });

  it('counts an emoji as one, and refuses the save past the limit', async () => {
    const user = await open();
    await fill(user, bioField(), EMOJI.repeat(501));
    expect(bioField()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Shorten this by 1 character.')).toBeInTheDocument();
    await user.click(save());
    expect(bioField()).toHaveFocus();
    expect(sent()).toHaveLength(0);

    await fill(user, bioField(), EMOJI.repeat(500));
    expect(bioField()).not.toHaveAttribute('aria-invalid');
    expect(screen.getByText('500 / 500')).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0].bio).toBe(EMOJI.repeat(500));
  });

  it('refuses a location past its limit', async () => {
    const user = await open();
    await fill(user, locationField(), 'x'.repeat(103));
    expect(screen.getByText('Shorten this by 3 characters.')).toBeInTheDocument();
    await user.click(save());
    expect(locationField()).toHaveFocus();
    expect(sent()).toHaveLength(0);
  });
});
