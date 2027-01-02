import { act, fireEvent, render, screen } from '@testing-library/react';
import { lazy, useState, type ComponentType } from 'react';
import { BrowserRouter, Link, MemoryRouter, Navigate, Route, Routes, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/test/deferred';
import { stubMotion } from '@/test/motion';

const classes = vi.hoisted(() => ({ select: (() => {}) as (id: string) => void }));

// The shell's pieces, down to what this test presses.
vi.mock('@features/app/components/Layout/Sidebar', () => ({
  default: function Sidebar() {
    const navigate = useNavigate();
    return (
      <nav aria-label="Sidebar">
        {['projects', 'my-project', 'gone', 'home'].map((page) => (
          <button key={page} type="button" onClick={() => navigate(`/app/${page}`)}>{page}</button>
        ))}
        <button type="button" data-switches-class="" onClick={() => classes.select('b')}>Class b</button>
      </nav>
    );
  },
}));
vi.mock('@features/app/components/Layout/Header', () => ({
  default: () => (
    <header className="app-header">
      <h1 className="app-header__page-title"><Link to="/app/projects">Crumb</Link></h1>
      <Link to="/app/projects/9">Notification</Link>
      <Link className="app-header__back" to="/app/projects/9">Header back</Link>
    </header>
  ),
}));
vi.mock('@features/app/components/Layout/PreviewBanner', () => ({ default: () => null }));
vi.mock('@features/app/components/Layout/ClassRouteGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@features/messages/components/MessageWidget', () => ({ MessageWidget: () => null }));
vi.mock('@features/search/components/CommandPalette', () => ({
  CommandPalette: function CommandPalette() {
    const navigate = useNavigate();
    return <input aria-label="Search" onKeyDown={() => navigate('/app/projects/3')} />;
  },
}));
vi.mock('@features/search/hooks/useSearchIndex', () => ({ useSearchIndex: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/classContext', async () => {
  const { createContext, useContext, useState: useClassState } = await import('react');
  const Selected = createContext('a');
  return {
    ClassProvider: function ClassProvider({ children }: { children: React.ReactNode }) {
      const [id, setId] = useClassState('a');
      classes.select = setId;
      return <Selected.Provider value={id}>{children}</Selected.Provider>;
    },
    useClass: () => ({ selectedClass: { id: useContext(Selected) } }),
  };
});
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: false }) }));

import AppView from '../AppView';

function Projects() {
  const [loaded, setLoaded] = useState(false);
  return (
    <div data-testid="projects">
      <Link to="/app/projects/1">Open 1</Link>
      <Link to="/app/projects?day=2">Next day</Link>
      <button type="button" onClick={() => setLoaded(true)}>Load</button>
      {loaded ? <p>Rows</p> : <p>Skeleton</p>}
      <div role="dialog"><Link to="/app/projects/2">From a dialog</Link></div>
    </div>
  );
}

function Project() {
  const navigate = useNavigate();
  return (
    <div data-testid="project">
      <button type="button" onClick={() => navigate(-1)}>Browser back</button>
      <Link to="/app/projects">Back to projects</Link>
    </div>
  );
}

/** As My Project: its skeleton, then the one project. */
function MyProject() {
  const [found, setFound] = useState(false);
  if (found) return <Navigate to="/app/projects/1" replace />;
  return <div data-testid="my-project"><button type="button" onClick={() => setFound(true)}>Found</button></div>;
}

const show = (path = '/app/home') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppView />}>
          <Route path="/app/home" element={<div data-testid="home">Home</div>} />
          <Route path="/app/projects" element={<Projects />} />
          <Route path="/app/projects/:id" element={<Project />} />
          <Route path="/app/my-project" element={<MyProject />} />
          <Route path="/app/gone" element={<Navigate to="/app/projects" replace />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

const press = (name: string) => fireEvent.click(screen.getByText(name));
const main = () => screen.getByRole('main');

describe('AppView — a page arriving', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());

  /** What has played since the last look: the element, whether it travelled, and its time. */
  const played = () =>
    motion.played.splice(0).map(({ el, frames, timing }) => [
      el.getAttribute('data-testid') ?? el.className, frames[0].translate ?? 'fade', timing.duration,
    ]);

  it('fades in from the sidebar, once, without the header', () => {
    show();
    expect(played()).toEqual([]); // the first page is there at once
    press('projects');
    expect(played()).toEqual([['projects', 'fade', 160]]);
    press('Load');
    expect(played()).toEqual([]);
    press('Next day');
    expect(played()).toEqual([]);
  });

  it('comes from the right going deeper, and clips the page for as long', async () => {
    show('/app/projects');
    press('Open 1');
    expect(played()).toEqual([['project', '8px 0px', 240]]);
    expect(main()).toHaveAttribute('data-arriving');
    await motion.finish();
    expect(main()).not.toHaveAttribute('data-arriving');
  });

  it('is there at once going back or up', () => {
    show('/app/projects');
    press('Open 1');
    played();
    press('Browser back');
    expect(screen.getByTestId('projects')).toBeInTheDocument();
    press('Open 1');
    played();
    press('Back to projects');
    expect(played()).toEqual([]);
    press('Open 1');
    played();
    press('Crumb');
    expect(played()).toEqual([]);
  });

  it("plays nothing for the header's back button, as for a crumb", () => {
    show('/app/projects');
    press('Header back');
    expect(screen.getByTestId('project')).toBeInTheDocument();
    expect(played()).toEqual([]);
  });

  it('fades from the header and from a dialog drawn in the page', () => {
    show('/app/projects');
    press('Notification');
    expect(played()).toEqual([['project', 'fade', 160]]);
    press('Crumb');
    press('From a dialog');
    expect(played()).toEqual([['project', 'fade', 160]]);
  });

  it('counts Enter as a press: a search result picked by keyboard, after a click in the page', () => {
    show('/app/projects');
    press('Load');
    fireEvent.keyDown(screen.getByLabelText('Search'), { key: 'Enter' });
    expect(played()).toEqual([['project', 'fade', 160]]);
  });

  it('keeps the press that led to a page while its code loads, whatever is pressed meanwhile', async () => {
    const code = deferred<{ default: ComponentType }>();
    const Late = lazy(() => code.promise);
    window.history.replaceState(null, '', '/app/projects');
    render(
      <BrowserRouter>
        <Routes>
          <Route element={<AppView />}>
            <Route path="/app/projects" element={<Projects />} />
            <Route path="/app/projects/:id" element={<Late />} />
          </Route>
        </Routes>
      </BrowserRouter>,
    );
    press('Open 1');
    fireEvent.click(screen.getByRole('banner')); // the header: a fade, if it had led there
    expect(played()).toEqual([]);
    await act(async () => code.resolve({ default: Project }));
    expect(played()).toEqual([['project', '8px 0px', 240]]);
    window.history.replaceState(null, '', '/');
  });

  it('plays once for a page that redirects', () => {
    show();
    press('my-project');
    expect(played()).toEqual([['my-project', 'fade', 160]]);
    press('Found');
    expect(screen.getByTestId('project')).toBeInTheDocument();
    expect(played()).toEqual([]);
  });

  it('gives the arrival of a page that only redirects to the one it leads to', () => {
    show();
    press('gone');
    expect(played()).toEqual([['projects', 'fade', 160]]);
  });

  it('ends an arrival when the next page comes', () => {
    show('/app/projects');
    press('Open 1');
    expect(main()).toHaveAttribute('data-arriving');
    press('home');
    expect(main()).not.toHaveAttribute('data-arriving');
    expect(played().at(-1)).toEqual(['home', 'fade', 160]);
  });

  it('fades for a class picked from a menu, not for one the page selects', () => {
    show();
    press('Class b');
    expect(played()).toEqual([['home', 'fade', 160]]);
    act(() => classes.select('a'));
    expect(played()).toEqual([]);
  });

  it('only fades under reduced motion', () => {
    motion.restore();
    motion = stubMotion({ reduced: true });
    show('/app/projects');
    press('Open 1');
    expect(played()).toEqual([['project', 'fade', 160]]);
    expect(main()).not.toHaveAttribute('data-arriving');
  });
});
