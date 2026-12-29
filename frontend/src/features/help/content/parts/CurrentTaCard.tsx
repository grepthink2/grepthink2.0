import type { ReactNode } from 'react';
import { GraduationCap, UserMinus } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { CountBadge } from '@components/CountBadge/CountBadge';
import { sample } from '../sample';
import './parts.scss';

/** Current TAs on TA Management, with the sample TA's card in it, as TAManagement.tsx lays it out. */
export function CurrentTaCard({ children }: { children: ReactNode }) {
  return (
    <Card>
      <div className="gt-scene-stack">
        <div className="gt-scene-row">
          <GraduationCap size={18} />
          <span className="gt-scene-heading">Current TAs</span>
          <CountBadge count={1} />
        </div>
        <Card bordered>
          <div className="gt-scene-stack">
            <div className="gt-scene-row gt-scene-row--spread">
              <span className="gt-scene-name">{sample.ta}</span>
              <span className="gt-scene-wide">
                <Button size="sm" variant="danger-ghost" iconLeft={<UserMinus size={15} />}>Remove TA</Button>
              </span>
            </div>
            {children}
          </div>
        </Card>
      </div>
    </Card>
  );
}
