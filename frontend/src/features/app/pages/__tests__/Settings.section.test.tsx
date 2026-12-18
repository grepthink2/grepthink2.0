/** Settings opens on the section it is told to, Profile otherwise. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY, setThemeMode } from '@/lib/theme';

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'ann@gmail.com', user_metadata: {} }, canCreateClasses: false }),
}));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ classes: [] }) }));
vi.mock('@/lib/institutions', () => ({ useInstitutions: () => [] }));
vi.mock('@/lib/supabaseClient', () => ({ supabase: { storage: { from: vi.fn() } } }));
vi.mock('@/lib/api', async () => {
  const { ApiError } = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return {
    ApiError,
    apiRequest: vi.fn().mockResolvedValue({ id: 'u1', email: 'ann@gmail.com', role: 'student' }),
    api: {
      checkEmail: vi.fn(),
      getEmailPreferences: vi.fn().mockResolvedValue({ preferences: [] }),
      updateEmailPreferences: vi.fn(),
      getMcpConnections: vi.fn().mockResolvedValue({ connections: [] }),
    },
  };
});

vi.mock('@/lib/api/calendarFeed', () => ({
  calendarFeedApi: { getCalendarFeed: vi.fn().mockResolvedValue({ enabled: false, path: null, last_fetched_at: null }) },
}));

import Settings from '../Settings';

const current = () => screen.getAllByRole('button').filter((button) => button.getAttribute('aria-current') === 'true');

describe('Settings — the section it opens on', () => {
  afterEach(() => {
    setThemeMode('system');
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.removeAttribute('data-theme');
  });

  it('is Profile unless another is named', () => {
    render(<Settings isOpen onClose={() => {}} />);
    expect(current().map((button) => button.textContent)).toEqual(['Profile']);
  });

  it.each([
    ['general', 'General'],
    ['email', 'Email'],
    ['calendar', 'Calendar'],
    ['apps', 'Connected apps'],
    ['profile', 'Profile'],
  ] as const)('is %s when asked', (section, label) => {
    render(<Settings isOpen onClose={() => {}} initialSection={section} />);
    expect(current().map((button) => button.textContent)).toEqual([label]);
  });

  it('lists General after Profile and applies the theme as soon as it is selected', async () => {
    setThemeMode('system');
    const user = userEvent.setup();
    render(<Settings isOpen onClose={() => {}} />);
    const nav = within(screen.getByRole('navigation'));
    expect(nav.getAllByRole('button').slice(0, 2).map((button) => button.textContent)).toEqual(['Profile', 'General']);
    await user.click(nav.getByRole('button', { name: 'General' }));

    const theme = within(screen.getByRole('radiogroup', { name: 'Theme' }));
    expect(theme.getByRole('radio', { checked: true })).toHaveTextContent('System');
    for (const choice of ['Dark', 'Light'] as const) {
      await user.click(theme.getByRole('radio', { name: choice }));
      expect(theme.getByRole('radio', { checked: true })).toHaveTextContent(choice);
      expect(document.documentElement).toHaveAttribute('data-theme', choice.toLowerCase());
      expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe(choice.toLowerCase());
    }
    expect(screen.queryByRole('button', { name: 'Save Changes' })).not.toBeInTheDocument();
  });
});
