import type { ReactNode } from 'react';
import { Video } from 'lucide-react';
import { Card } from '@components/Card/Card';
import './parts.scss';

/** The bar on Final Reviews with the Zoom link that every review shares, as FinalReviews.tsx lays it out. */
export function ReviewZoomRoom({ children }: { children: ReactNode }) {
  return (
    <Card>
      <div className="gt-scene-stack">
        <div className="gt-scene-row"><Video size={16} /><span className="gt-scene-name">Shared Zoom room</span></div>
        {children}
      </div>
    </Card>
  );
}
