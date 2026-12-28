import React, { lazy, startTransition, Suspense, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, X, Lock } from 'lucide-react';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { usePresence } from '@/components/hooks/usePresence';
import { usePreview } from '@/lib/previewContext';
import './PreviewBanner.scss';

// Loaded with the first refusal, so the entry chunk every visitor downloads has none of it.
const ToastStack = lazy(() => import('@/components/Toast/Toast').then((m) => ({ default: m.ToastStack })));

/**
 * Sticky bar shown while an instructor is in "View class as student" preview. It
 * keeps the read-only state visible at all times and offers a one-click exit.
 * Also surfaces a transient toast when a blocked write is attempted (the API
 * guard dispatches a `preview:blocked` window event).
 */
const PreviewBanner: React.FC = () => {
  const { isPreviewing, exitPreview } = usePreview();
  const navigate = useNavigate();
  const bannerRef = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = usePresence(isPreviewing, bannerRef);
  // The refusal on show, by number: another blocked write puts a new toast in its place.
  const [refusal, setRefusal] = useState<{ on: boolean; id: number }>({ on: false, id: 0 });

  useEffect(() => {
    if (!isPreviewing) return;
    const onBlocked = () => setRefusal(({ id }) => ({ on: true, id: id + 1 }));
    window.addEventListener('preview:blocked', onBlocked);
    return () => {
      window.removeEventListener('preview:blocked', onBlocked);
      // It speaks of the preview, so it goes with it.
      setRefusal(({ id }) => ({ on: false, id }));
    };
  }, [isPreviewing]);

  if (!mounted) return null;

  const handleExit = () => {
    // Back to Home, which every role may open, in one transition with the preview's end: the
    // router navigates in a transition, and a preview ended on its own would meet the class route
    // guard on the student page it is on.
    startTransition(() => {
      exitPreview();
      navigate('/app/home');
    });
  };

  return (
    <>
      <div ref={bannerRef} className={`preview-banner${leaving ? ' preview-banner--leaving' : ''}`} role="status">
        <span className="preview-banner__label">
          <Eye size={16} className="preview-banner__eye" />
          Previewing as student
          <span className="preview-banner__pill">
            <Lock size={11} /> Read only
          </span>
        </span>
        <button type="button" className="preview-banner__exit" onClick={handleExit}>
          <X size={15} />
          Exit preview
        </button>
      </div>

      {refusal.id > 0 && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <ToastStack
              toasts={refusal.on ? [{ id: refusal.id, variant: 'info', message: 'Read-only preview — changes are disabled.' }] : []}
              onDismiss={() => setRefusal(({ id }) => ({ on: false, id }))}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
};

export default PreviewBanner;
