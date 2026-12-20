import React from 'react';
import { Skeleton } from '@/components/Skeleton/Skeleton';

/**
 * Fallback for the shared route-level <Suspense> boundary in AppView, shown
 * while a lazily-loaded page chunk (see the `React.lazy` routes in App.tsx)
 * is being fetched. Generic: it can precede any page, so it does not mirror
 * a layout (a page's own skeleton does that once its code has loaded). It
 * follows AppView's auth-loading gate (a centered shimmer stack).
 */
export const PageFallback: React.FC = () => (
  <div
    className="page-fallback"
    aria-busy="true"
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '40vh',
      width: '100%',
    }}
  >
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
      <Skeleton width={220} height={22} />
      <Skeleton width={280} height={14} />
    </div>
  </div>
);

export default PageFallback;
