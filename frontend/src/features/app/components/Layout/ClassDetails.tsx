import React, { useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { DrawnCheck, SwapLabel } from '@/components/SwapLabel/SwapLabel';
import './ClassDetails.scss';

interface ClassDetailsProps {
  description?: string | null;
  accessCode?: string | null;
}

/**
 * A class's description and its access code, which copies when pressed. In the header of an
 * instructor's class pages; on phones, where that is one row, on the Dashboard instead.
 */
export const ClassDetails: React.FC<ClassDetailsProps> = ({ description, accessCode }) => {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  if (!description && !accessCode) return null;

  const copy = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    // A second press starts the two seconds again.
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="class-details">
      {description && <span className="class-details__term">{description}</span>}
      {accessCode && (
        <>
          {description && <span className="class-details__dot">•</span>}
          <span className="class-details__label">Access Code:</span>
          <button
            type="button"
            className={`class-details__pill${copied ? ' class-details__pill--copied' : ''}`}
            onClick={() => copy(accessCode)}
            aria-label="Copy access code"
            title="Copy access code"
          >
            <span className="class-details__code">{accessCode}</span>
            <span className={`class-details__copy${copied ? ' class-details__copy--copied' : ''}`} aria-hidden="true">
              <SwapLabel name={copied ? 'copied' : 'copy'}>
                {copied ? <DrawnCheck size={14} /> : <Copy size={14} />}
              </SwapLabel>
            </span>
          </button>
        </>
      )}
    </div>
  );
};
