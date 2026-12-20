import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPEN_SETTINGS_EVENT } from '@/lib/openSettings';
import SettingsRedirect from '../SettingsRedirect';

function Home() {
  return <output data-testid="at">{useLocation().pathname}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app/home" element={<Home />} />
        <Route path="/app/settings/:section?" element={<SettingsRedirect />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SettingsRedirect', () => {
  const asked = vi.fn();
  const listen = (event: Event) => asked((event as CustomEvent<{ section: string }>).detail.section);

  beforeEach(() => window.addEventListener(OPEN_SETTINGS_EVENT, listen));
  afterEach(() => {
    window.removeEventListener(OPEN_SETTINGS_EVENT, listen);
    asked.mockReset();
  });

  it.each(['email', 'profile', 'general', 'calendar', 'apps'])('goes Home from /app/settings/%s and asks for that section', (section) => {
    renderAt(`/app/settings/${section}`);
    expect(screen.getByTestId('at')).toHaveTextContent('/app/home');
    expect(asked).toHaveBeenCalledWith(section);
  });

  it('asks for Profile when the link names no section', () => {
    renderAt('/app/settings');
    expect(screen.getByTestId('at')).toHaveTextContent('/app/home');
    expect(asked).toHaveBeenCalledExactlyOnceWith('profile');
  });

  it('goes Home alone for a section Settings does not have', () => {
    renderAt('/app/settings/billing');
    expect(screen.getByTestId('at')).toHaveTextContent('/app/home');
    expect(asked).not.toHaveBeenCalled();
  });
});
