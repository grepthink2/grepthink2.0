import type { ReactNode } from 'react';
import { Fold } from '@/components/Fold/Fold';
import './GapFold.scss';

interface GapFoldProps {
  open: boolean;
  /** Where its gap is: 'before' it, or 'after' it for the first thing in its column. @default 'before' */
  gap?: 'before' | 'after';
  children: ReactNode;
}

/**
 * A Fold in a column that spaces its children with `gap`. The column sets `--fold-gap` to that gap; the fold holds
 * its own share of it, so the gap opens and closes with the content.
 */
export function GapFold({ open, gap = 'before', children }: GapFoldProps) {
  return (
    <Fold open={open} className={`gap-fold gap-fold--${gap}`}>
      <div className="gap-fold__content">{children}</div>
    </Fold>
  );
}
