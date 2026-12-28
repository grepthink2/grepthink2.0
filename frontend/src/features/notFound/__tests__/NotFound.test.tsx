import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/test/deferred';
import { jsonResponse } from '@/test/jsonResponse';

type AuthListener = (event: string, session: unknown) => void;

const session = { access_token: 'token', user: { id: 'maya', email: 'maya@example.edu', user_metadata: { role: 'student' } } };
const auth = vi.hoisted(() => ({
  session: null as unknown,
  /** Settles when the stored session has been read. */
  read: Promise.resolve() as Promise<unknown>,
  listener: null as null | ((event: string, session: unknown) => void),
}));

vi.mock('@/lib/supabaseClient', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      auth: {
        getSession: () => auth.read.then(() => ({ data: { session: auth.session } })),
        onAuthStateChange: (listener: AuthListener) => {
          auth.listener = listener;
          return { data: { subscription: { unsubscribe: () => {} } } };
        },
        signInWithPassword: () => {
          auth.session = session;
          auth.listener?.('SIGNED_IN', session);
          return Promise.resolve({ error: null });
        },
      },
      realtime: { setAuth: () => {} },
      channel: () => channel,
      removeChannel: () => {},
    },
  };
});
// The animated background needs a canvas, which jsdom has not.
vi.mock('@features/auth/components/GradientBackGroundWrapper', () => ({ default: () => null }));

import App from '@/App';
import { AuthProvider } from '@/lib/auth';

function open(address: string, { signedIn }: { signedIn: boolean }) {
  auth.session = signedIn ? session : null;
  window.history.replaceState(null, '', address);
  return render(<AuthProvider><App /></AuthProvider>);
}

const heading = { name: 'This page is not here' };
const robots = () => document.head.querySelector('meta[name="robots"]');

// A person with nothing yet, for whichever list the shell asks for.
const EMPTY = { classes: [], conversations: [], notifications: [], items: [], unread_count: 0 };

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(jsonResponse(200, String(url).includes('/api/profiles/me') ? { id: 'maya', role: 'student' } : EMPTY)));
});

afterEach(() => {
  vi.unstubAllGlobals();
  auth.read = Promise.resolve();
  delete document.documentElement.dataset.theme;
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('an address the app does not have', () => {
  it('says so outside the app, and leads to the start page when signed out', async () => {
    open('/nowhere', { signedIn: false });
    expect(await screen.findByRole('heading', { level: 1, ...heading })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Go to the start page' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(document.querySelector('.gt-slug')).not.toBeNull();
  });

  it('leads Home when signed in', async () => {
    open('/nowhere', { signedIn: true });
    expect(await screen.findByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/app/home');
    expect(screen.queryByRole('link', { name: 'Go to the start page' })).toBeNull();
  });

  it('offers no way out until it knows whether the reader is signed in', async () => {
    const reading = deferred<void>();
    auth.read = reading.promise;
    open('/nowhere', { signedIn: true });
    const main = within((await screen.findByRole('heading', heading)).closest('main')!);
    expect(main.queryByRole('link')).toBeNull();
    reading.resolve();
    expect(await main.findByRole('link')).toHaveAccessibleName('Go to Home');
  });

  it('is light outside the app, whatever the theme', async () => {
    document.documentElement.dataset.theme = 'dark';
    const { container } = open('/nowhere', { signedIn: false });
    await screen.findByRole('heading', heading);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(container.querySelector('.not-found-page')).toHaveAttribute('data-theme', 'light');
  });

  it('shows inside the shell under /app, and asks search engines to leave it out until the reader goes Home', async () => {
    const { container } = open('/app/nowhere', { signedIn: true });
    const page = within(await screen.findByRole('main'));
    expect(await page.findByRole('heading', { level: 1, ...heading })).toBeInTheDocument();
    expect(container.querySelector('.sidebar')).not.toBeNull();
    expect(container.querySelector('.app-header')).not.toBeNull();
    expect(container.querySelector('.landing-header')).toBeNull();
    expect(robots()).toHaveAttribute('content', 'noindex');

    await userEvent.click(page.getByRole('link', { name: 'Go to Home' }));
    await waitFor(() => expect(screen.queryByRole('heading', heading)).toBeNull());
    expect(window.location.pathname).toBe('/app/home');
    expect(robots()).toBeNull();
  });

  it('asks for sign-in first under /app, then comes back to the address', async () => {
    open('/app/nowhere?from=email', { signedIn: false });
    await userEvent.type(await screen.findByLabelText('Email'), 'maya@example.edu');
    expect(window.location.pathname).toBe('/login');
    await userEvent.type(screen.getByLabelText('Password'), 'long-enough-1');
    await userEvent.click(screen.getByRole('button', { name: 'Login' }));

    expect(await screen.findByRole('heading', heading)).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe('/app/nowhere?from=email');
  });
});

describe('an address the app has', () => {
  it('still goes from an unknown project to the showcase', async () => {
    open('/projects/unknown', { signedIn: false });
    await waitFor(() => expect(window.location.pathname).toBe('/projects'));
    expect(await screen.findByRole('heading', { name: /Built by UC Santa Cruz students/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', heading)).toBeNull();
  });

  it.each(['/Contact', '/contact/'])('opens %s as the contact page', async (address) => {
    open(address, { signedIn: false });
    await waitFor(() => expect(document.querySelector('.contact-page')).not.toBeNull());
    expect(screen.queryByRole('heading', heading)).toBeNull();
  });
});
