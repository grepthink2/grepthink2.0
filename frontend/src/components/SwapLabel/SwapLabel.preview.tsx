import { useState } from 'react';
import { Copy } from 'lucide-react';
import type { PreviewMeta } from '@components/previewMeta';
import { Button } from '@components/Button/Button';
import { DrawnCheck, SwapLabel } from './SwapLabel';

export const meta: PreviewMeta = { group: 'Display', height: 240 };

const COPY = <><Copy size={14} aria-hidden="true" /> Copy link</>;
const COPIED = <><DrawnCheck size={14} /> Copied</>;

export default function SwapLabelPreview() {
  const [copied, setCopied] = useState(false);
  const [draws, setDraws] = useState(0);
  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">A label that changes: the button keeps its width</p>
        <div className="ds-row">
          <Button variant="outline" onClick={() => setCopied(!copied)}>
            <SwapLabel name={copied ? 'copied' : 'copy'} widest={[COPY, COPIED]}>{copied ? COPIED : COPY}</SwapLabel>
          </Button>
        </div>
      </section>
      <section className="ds-section">
        <p className="ds-caption">DrawnCheck: draws once as it mounts, or still</p>
        <div className="ds-row" style={{ alignItems: 'center' }}>
          <DrawnCheck key={draws} size={24} />
          <DrawnCheck size={24} still />
          <Button variant="outline" size="sm" onClick={() => setDraws(draws + 1)}>Draw it again</Button>
        </div>
      </section>
    </div>
  );
}
