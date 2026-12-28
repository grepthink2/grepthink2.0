import type { ReactNode } from 'react';
import type { SceneProps } from '@components/Scene/Scene';
import type { ClassRole } from '@/lib/api';

/** Whose guides: a reader sees one role's and never hears of the others. */
export type HelpRole = ClassRole;

export interface GuideStep {
  /** One sentence of at most 14 words, with **bold** round the name of a control. */
  text: string;
  /** The id of its scene. */
  scene: string;
  /** Who a conditional step is for: "Scrum masters only". It stays in everyone's count. */
  only?: string;
}

/** What "Take me there" opens, a page or one of the app's dialogs, and the name of that place. */
export type GuideOpen = ({ to: string } | { dialog: 'join-class' | 'create-class' }) & { label: string };

export interface Guide {
  id: string;
  /** The task as the reader would ask it, at most four words: "Submit a TSR". */
  title: string;
  /** What the reader will have done. */
  outcome: string;
  /** The card's icon, by its lucide name: "ClipboardList". */
  icon: string;
  open: GuideOpen;
  /** Two to four. */
  steps: GuideStep[];
}

/** A scene as a guide's file exports it. `draw` gives the contents; the rest is Scene's props, and what keeps it true. */
export interface DrawnScene {
  /** The page or dialog it is a picture of, as the interface names it. */
  place: string;
  /** The file it is a picture of, from `frontend/src`: "features/app/config/sidebar.ts". */
  from: string;
  /** The words of the picture that must still be in that file. */
  says: string[];
  spotlight: NonNullable<SceneProps['spotlight']>;
  anchor?: SceneProps['anchor'];
  draw: () => ReactNode;
}

/** One role's guides, by id and in order. An id that has no guide yet is not listed. */
export interface GuideSet {
  /** The first three, a numbered path. */
  start_here: string[];
  more: string[];
}

/** Everything the page shows. Guides and scenes are by their ids. */
export interface HelpContent {
  sets: Record<HelpRole, GuideSet>;
  guides: Record<string, Guide>;
  scenes: Record<string, DrawnScene>;
}
