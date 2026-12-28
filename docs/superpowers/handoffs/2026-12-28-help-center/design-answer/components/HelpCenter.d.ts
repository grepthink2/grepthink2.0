import * as React from 'react';
import type { DrawnScene, Guide } from './GuidePlayer';

export interface HelpCenterProps {
  /** Whose guides these are, for the label. Left out while the classes load. */
  reader?: { label: string; class: string | null };
  /** One role's guide ids. Left out while the role is not known: skeleton cards show. */
  set?: { start_here: string[]; more: string[] };
  guides: Record<string, Omit<Guide, 'id'>>;
  scenes: Record<string, DrawnScene>;
  contact: { text: string; link: string; href: string };
  /** The guide in the address. One that is not in `set` opens nothing. */
  openId?: string;
  /** Its step, from 0. @default 0 */
  step?: number;
  onOpen: (guideId: string) => void;
  onStep: (step: number) => void;
  onClose: () => void;
  onGo: (guide: Guide) => void;
  /** Nothing arrives (galleries). @default false */
  still?: boolean;
}

/** The Help Center page, for one reader. */
export function HelpCenter(props: HelpCenterProps): React.JSX.Element;
