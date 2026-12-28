import * as React from 'react';

export interface GuideCardProps {
  /** The task as the reader would ask it, at most four words: "Submit a TSR". */
  title: string;
  /** One line: what you will have done at the end. */
  outcome: string;
  /** A lucide name the kit's Icon carries. Not drawn on a numbered card. */
  icon: string;
  /** Its place in the Start here row. Makes it the larger card. */
  number?: number;
  /** Opens the guide. */
  onOpen: () => void;
  /** The guide's id, as `data-guide`, for giving focus back to the card. */
  guideId?: string;
}

/** One guide in the list. The whole card is one button. */
export function GuideCard(props: GuideCardProps): React.JSX.Element;
