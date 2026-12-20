import * as React from 'react';

/** What a step's `render` and the `aside` receive. */
export interface WizardContext<D> {
  /** Every step's answers, in one object the Wizard keeps. */
  draft: D;
  /** Merge a patch into the draft (or compute one from the current draft). */
  set: (patch: Partial<D> | ((draft: D) => Partial<D>)) => void;
  /** This step's errors, by the key the step chose. Empty until the step has been refused once. */
  errors: Record<string, string>;
  /** Go to a step the user has visited, by id. */
  goTo: (stepId: string) => void;
  readOnly: boolean;
  /** The final save is in flight. */
  saving: boolean;
  stepIndex: number;
  stepCount: number;
}

export interface WizardStep<D> {
  id: string;
  /** The Stepper's label, and the step's heading unless `heading` is set. */
  label: string;
  heading?: React.ReactNode;
  /** One or two sentences under the heading. */
  lede?: React.ReactNode;
  /** Marks the step "Optional" in the Stepper. An optional step has no `validate`, or one that passes when empty. */
  optional?: boolean;
  /** Leave the step out while this returns true. Only a step after the current one may appear or go. */
  hidden?: (draft: D) => boolean;
  /** The step's errors by key, or nothing when it is valid. Called on every change; shown only after an attempt to advance. */
  validate?: (draft: D) => Record<string, string> | null | undefined;
  /** The step's fields. Put `errors[key]` on the field it belongs to. */
  render?: (ctx: WizardContext<D>) => React.ReactNode;
  /** The step's answers for Review, as they will be saved. A blank value shows "—". */
  summary?: (draft: D) => Array<{ label: string; value?: React.ReactNode | string[] | null }>;
  /** Makes this step the Review: it renders every other step's `summary`. Put it last. */
  review?: boolean;
}

export interface WizardProps<D = Record<string, unknown>> {
  /** 'page': the page's content. 'dialog': the body of the kit's Modal. @default 'page' */
  container?: 'page' | 'dialog';
  /** Dialog only. @default true */
  open?: boolean;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Three to six. Past six the Stepper shows "Step n of N" at every width. */
  steps: Array<WizardStep<D>>;
  /** Read once, when the Wizard mounts. A later value never resets the draft. */
  initialDraft?: D;
  /** @default 0 */
  initialStep?: number;
  /** The last step's verb. @default 'Finish' */
  finishLabel?: string;
  /** @default 'Saving…' */
  finishBusyLabel?: string;
  /** Saves the draft. Reject with an Error to keep the draft and show its message with a retry. */
  onFinish?: (draft: D) => void | Promise<unknown>;
  /** An extra action in the foot ("Use defaults", "Skip"). `confirm` asks first when the draft has changes. */
  secondaryAction?: {
    label: string;
    onClick?: (draft: D) => void | Promise<unknown>;
    confirm?: { title: string; message: React.ReactNode; confirmLabel?: string };
  };
  /** Shows Cancel, and is called once the user has left (after the confirmation, if the draft had changes). Omit where the wizard cannot be left. */
  onCancel?: () => void;
  /** @default 'Cancel' */
  cancelLabel?: string;
  /** Context beside the body on wide screens (under it below 900px), on every step. Page only. */
  aside?: (ctx: WizardContext<D>) => React.ReactNode;
  asideTitle?: string;
  /** One standing line under the foot: what is saved, and when. */
  note?: React.ReactNode;
  /** Every saving control is off, with `readOnlyReason` (a preview). The steps can still be walked. */
  readOnly?: boolean;
  readOnlyReason?: string;
  /** Dialog only: the Modal's size. @default 'lg' */
  modalSize?: 'sm' | 'md' | 'lg';
  /** Render dialogs in place rather than in a portal (galleries). @default true */
  portal?: boolean;
  onStepChange?: (stepId: string, index: number) => void;
  /** Demo and tests: steps already visited, and steps already refused once. */
  initialVisited?: string[];
  initialAttempted?: string[];
  /** Galleries only: open in a state that otherwise takes interaction to reach. */
  initialState?: { dirty?: boolean; confirm?: 'leave' | 'secondary'; saving?: boolean; failure?: string };
  className?: string;
}

/** A flow of named steps over one kept draft. */
export function Wizard<D>(props: WizardProps<D>): React.JSX.Element | null;
export function WizardReview<D>(props: { steps: Array<WizardStep<D>>; draft: D; onEdit: (stepId: string) => void }): React.JSX.Element;
