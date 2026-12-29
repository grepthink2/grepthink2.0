import * as React from 'react';

export interface StartHereProps {
  /** Three guides, in the order a new person does them. */
  guides: Array<{ id: string; title: string; outcome: string; icon: string }>;
  onOpen: (guideId: string) => void;
  /** @default 'Start here' */
  title?: string;
}

/** The first three guides of a role, as a numbered path. */
export function StartHere(props: StartHereProps): React.JSX.Element;
