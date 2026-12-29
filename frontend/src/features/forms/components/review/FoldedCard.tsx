import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Fold } from '@components/Fold/Fold';
import './review.scss';

/** Something to read that most visits do not need: its title, until it is opened. */
export function FoldedCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <Card
      className="fb-folded-card"
      title={title}
      subtitle={subtitle}
      divided={open}
      padded={false}
      actions={(
        <Button size="sm" variant="ghost" aria-expanded={open} iconRight={<Chevron size={14} aria-hidden="true" />} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show'}{' '}<span className="gt-visually-hidden">“{title}”</span>
        </Button>
      )}
    >
      <Fold open={open}>
        <div className="fb-folded">{children}</div>
      </Fold>
    </Card>
  );
}
