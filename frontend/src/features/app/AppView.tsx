import React, { useEffect, useRef, useState, Suspense, type RefObject } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import type { AppOutletContext } from '@/features/app/appOutletContext';
import Sidebar from '@features/app/components/Layout/Sidebar';
import Header from '@features/app/components/Layout/Header';
import PreviewBanner from '@features/app/components/Layout/PreviewBanner';
import ClassRouteGuard from '@features/app/components/Layout/ClassRouteGuard';
import { lazyModal } from '@/lib/lazyModal';
import { OPEN_CLASS_SELECTOR_EVENT } from '@/lib/openClassSelector';
import { OPEN_CREATE_CLASS_EVENT, OPEN_JOIN_CLASS_EVENT } from '@/lib/openClassDialogs';
import { OPEN_SETTINGS_EVENT, type SettingsSection } from '@/lib/openSettings';
import PageFallback from '@features/app/components/PageFallback';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { usePresence } from '@/components/hooks/usePresence';
import { reloadPage } from '@/lib/reloadPage';
import { ClassProvider } from '@/lib/classContext';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/lib/previewContext';
import { MessageWidget } from '@features/messages/components/MessageWidget';
import { CommandPalette } from '@features/search/components/CommandPalette';
import { useSearchIndex } from '@features/search/hooks/useSearchIndex';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { usePageArrival } from './usePageArrival';
import './AppView.scss';

// The modals load on first open; the create-class form pulls in the date picker, and
// Settings is a whole page of account forms.
const CreateClassModal = lazyModal(
  () => import('@/features/app/components/Classes/CreateClassModal'),
  (p) => p.isOpen,
);
const JoinClassModal = lazyModal(
  () => import('@/features/app/components/Classes/JoinClassModal'),
  (p) => p.isOpen,
);
const Settings = lazyModal(() => import('@features/app/pages/Settings'), (p) => p.isOpen);

// A modal whose code fails to load (most often a tab left open across a deploy that removed the
// old files) shows this in a corner, so the shell stays usable. Its boundary sits here, not in
// lazyModal: lazy pages import lazyModal too, and an Alert import there splits Alert and Button
// out of the entry chunk into chunks of their own.
const modalLoadError = (
  <div className="app-modal-load-error">
    <Alert
      tone="error"
      title="Couldn't open this"
      actions={<Button size="sm" variant="outline" onClick={reloadPage}>Reload</Button>}
    >
      GrepThink may have been updated since this tab opened. Reload the page to get the latest version.
    </Alert>
  </div>
);

/**
 * Starts loading the command palette's dialog (CommandPalette's lazy import), when the header's search
 * trigger is hovered or focused. A failed load is reported when the dialog itself renders.
 */
const preloadPaletteDialog = () => {
  import('@features/search/components/PaletteDialog').catch(() => {});
};

/** Phones get the sidebar as an off-canvas drawer (Sidebar's own breakpoint). */
const PHONE_QUERY = '(max-width: 768px)';

/** Plays each page's arrival. A component of its own because it reads the selected class, inside ClassProvider. */
function PageArrival({ mainRef }: { mainRef: RefObject<HTMLElement | null> }) {
  usePageArrival(mainRef);
  return null;
}

const AppView: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { isPreviewing } = usePreview();
  const [isCreateClassModalOpen, setIsCreateClassModalOpen] = useState(false);
  const [isJoinClassModalOpen, setIsJoinClassModalOpen] = useState(false);
  // The section Settings is open on; null while it is closed.
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // The phone's nav drawer and its backdrop leave together.
  const navRef = useRef<HTMLDivElement>(null);
  const nav = usePresence(mobileNavOpen, navRef);
  const mainRef = useRef<HTMLElement>(null);
  // Focus inside the drawer goes to the button that opened it, as the drawer is about to be hidden: a dialog opened
  // from it then has somewhere to give focus back to.
  const closeMobileNav = () => {
    if (mobileNavOpen && navRef.current?.contains(document.activeElement)) {
      mainRef.current?.querySelector<HTMLElement>('.app-header__menu-button')?.focus({ preventScroll: true });
    }
    setMobileNavOpen(false);
  };
  const [searchOpen, setSearchOpen] = useState(false);
  const searchIndex = useSearchIndex(user?.id ?? null);
  const location = useLocation();

  // A page with no class asks for the class selector: on a phone it sits in the nav drawer, so open
  // that (the sidebar opens the class menu itself).
  useEffect(() => {
    const openDrawer = () => {
      if (typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches) setMobileNavOpen(true);
    };
    window.addEventListener(OPEN_CLASS_SELECTOR_EVENT, openDrawer);
    return () => window.removeEventListener(OPEN_CLASS_SELECTOR_EVENT, openDrawer);
  }, []);

  // A page asks for Settings on a section ("Edit profile"); the header and the sidebar open it on Profile.
  useEffect(() => {
    const open = (event: Event) => {
      setSettingsSection((event as CustomEvent<{ section?: SettingsSection }>).detail?.section ?? 'profile');
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, []);

  // A page asks for Join Class or Create Class (the Help Center's guides), which the sidebar opens itself.
  useEffect(() => {
    const join = () => setIsJoinClassModalOpen(true);
    const create = () => setIsCreateClassModalOpen(true);
    window.addEventListener(OPEN_JOIN_CLASS_EVENT, join);
    window.addEventListener(OPEN_CREATE_CLASS_EVENT, create);
    return () => {
      window.removeEventListener(OPEN_JOIN_CLASS_EVENT, join);
      window.removeEventListener(OPEN_CREATE_CLASS_EVENT, create);
    };
  }, []);

  const handleOpenCreateClassModal = () => {
    setIsCreateClassModalOpen(true);
  };

  const handleCloseCreateClassModal = () => {
    setIsCreateClassModalOpen(false);
  };

  const handleOpenJoinClassModal = () => {
    setIsJoinClassModalOpen(true);
  };

  const handleCloseJoinClassModal = () => {
    setIsJoinClassModalOpen(false);
  };

  // Close modals and the mobile nav drawer when navigation occurs. Adjusted
  // while rendering the new path, so nothing stays open into the next page.
  const [prevPathname, setPrevPathname] = useState(location.pathname);
  if (prevPathname !== location.pathname) {
    setPrevPathname(location.pathname);
    setIsCreateClassModalOpen(false);
    setIsJoinClassModalOpen(false);
    setMobileNavOpen(false);
  }

  if (authLoading) {
    return (
      <div
        className="app-view-loading"
        aria-busy="true"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}
      >
        <div className="loading-spinner">
          <Skeleton width={160} height={16} />
        </div>
      </div>
    );
  }

  return (
    // Keyed by account: the next account never sees the last one's classes.
    <ClassProvider key={user?.id ?? 'anon'}>
      <div className={`app-view${isPreviewing ? ' app-view--previewing' : ''}`}>
        <PreviewBanner />
        <Sidebar
          onOpenCreateClass={handleOpenCreateClassModal}
          onOpenJoinClass={handleOpenJoinClassModal}
          onOpenSettings={() => setSettingsSection('profile')}
          rootRef={navRef}
          mobileOpen={mobileNavOpen}
          mobileLeaving={nav.leaving}
          onMobileClose={closeMobileNav}
        />

        {/* Backdrop behind the mobile nav drawer */}
        {nav.mounted && (
          <div
            className={`app-nav-backdrop${nav.leaving ? ' app-nav-backdrop--leaving' : ''}`}
            onClick={closeMobileNav}
            aria-hidden="true"
          />
        )}

        <main className="app-main" ref={mainRef}>
          <Header
            onOpenSettings={() => setSettingsSection('profile')}
            onToggleNav={() => setMobileNavOpen((open) => !open)}
            onOpenSearch={() => setSearchOpen(true)}
            onPrefetchSearch={() => {
              searchIndex.refresh();
              preloadPaletteDialog();
            }}
          />
          {/* Single shared boundary for every lazily-loaded leaf route (see
              App.tsx). Scoped to the Outlet only — Sidebar/Header/modals
              above are siblings, not descendants, so they stay mounted and
              visible while a page chunk loads instead of being replaced by
              the fallback. Class pages open only for the roles they are
              for, by your role in the selected class. */}
          <ErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<PageFallback />}>
              <ClassRouteGuard>
                <Outlet
                  context={
                    { openJoinClassModal: handleOpenJoinClassModal } satisfies AppOutletContext
                  }
                />
              </ClassRouteGuard>
            </Suspense>
          </ErrorBoundary>
        </main>
        <PageArrival mainRef={mainRef} />

        {/* The modals, each in its own boundary: one that fails to load leaves the others be. */}
        <ErrorBoundary fallback={modalLoadError}>
          <CreateClassModal
            isOpen={isCreateClassModalOpen}
            onClose={handleCloseCreateClassModal}
          />
        </ErrorBoundary>
        <ErrorBoundary fallback={modalLoadError}>
          <JoinClassModal
            isOpen={isJoinClassModalOpen}
            onClose={handleCloseJoinClassModal}
          />
        </ErrorBoundary>
        <ErrorBoundary fallback={modalLoadError}>
          <Settings
            isOpen={settingsSection !== null}
            onClose={() => setSettingsSection(null)}
            initialSection={settingsSection ?? undefined}
          />
        </ErrorBoundary>

        {/* Global ⌘K search — one instance for every /app route. Its dialog and the chat panel
            below load on first open, so each gets a boundary like the modals'. */}
        <ErrorBoundary fallback={modalLoadError}>
          <CommandPalette
            open={searchOpen}
            onOpen={() => setSearchOpen(true)}
            onClose={() => setSearchOpen(false)}
            userId={user?.id ?? null}
            index={searchIndex}
          />
        </ErrorBoundary>

        {/* Floating chat tab — auto-hides on /app/messages* and screens < 768px. */}
        <ErrorBoundary fallback={modalLoadError}>
          <MessageWidget />
        </ErrorBoundary>
      </div>
    </ClassProvider>
  );
};

export default AppView;
