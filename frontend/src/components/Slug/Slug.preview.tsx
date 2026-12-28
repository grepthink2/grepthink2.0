import { useState } from 'react';
import { FileX } from 'lucide-react';
import type { PreviewMeta } from '@components/previewMeta';
import { Button } from '@components/Button/Button';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { Slug } from './Slug';

export const meta: PreviewMeta = { group: 'Display', height: 400, expects: '.gt-slug' };

export default function SlugPreview() {
  const [crossings, setCrossings] = useState(1);
  const visit = `crossing-${crossings}`;
  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">It comes in at the left edge and takes 45 seconds. Under reduced motion it is not drawn.</p>
        <div style={{ position: 'relative' }}>
          <EmptyState icon={<FileX size={28} />} title="This page is not here" description="The address may be mistyped, or the page may have moved." />
          <Slug visit={visit} />
        </div>
        <div className="ds-row">
          <Button variant="outline" size="sm" onClick={() => setCrossings((n) => n + 1)}>Cross again</Button>
        </div>
      </section>
    </div>
  );
}
