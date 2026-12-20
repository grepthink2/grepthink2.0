import { Check, CircleAlert } from 'lucide-react';
import { ProgressBar } from '../ProgressBar/ProgressBar';
import './Stepper.scss';

const stateText = {
  upcoming: 'not started',
  current: 'current step',
  visited: 'visited, not complete',
  done: 'completed',
  error: 'has errors',
};

export interface StepperStep {
  id?: string;
  label: string;
  /** Overrides the derived state. Only `error` changes the current step's appearance. */
  state?: keyof typeof stateText;
  optional?: boolean;
}

export interface StepperProps {
  steps: StepperStep[];
  /** Zero-based index. Earlier steps default to done and later steps to upcoming. @default 0 */
  current?: number;
  /** Enables returning to done, visited and errored steps other than the current one. */
  onStepClick?: (id: string | number, index: number) => void;
  /** Names the navigation landmark. @default 'Progress' */
  ariaLabel?: string;
  /** Uses the compact summary at every width. @default false */
  compact?: boolean;
  className?: string;
}

export function Stepper({
  steps, current = 0, onStepClick, ariaLabel = 'Progress', compact = false, className,
}: StepperProps) {
  const currentStep = steps[current];
  if (!currentStep) return null;

  const compactOnly = compact || steps.length >= 7;
  const errorCount = steps.filter((step) => step.state === 'error').length;
  const classes = ['gt-stepper', compactOnly && 'gt-stepper--compact', className].filter(Boolean).join(' ');

  return (
    <nav aria-label={ariaLabel} className={classes}>
      {!compactOnly && (
        <ol className="gt-stepper__list" role="list">
          {steps.map((step, index) => {
            const isCurrent = index === current;
            const state = isCurrent
              ? (step.state === 'error' ? 'error' : 'current')
              : step.state ?? (index < current ? 'done' : 'upcoming');
            const canReturn = !isCurrent && (state === 'done' || state === 'visited' || state === 'error');
            const content = (
              <>
                <span className="gt-stepper__marker" aria-hidden="true">
                  {state === 'done' ? <Check size={14} strokeWidth={2.6} />
                    : state === 'error' ? <CircleAlert size={14} strokeWidth={2.4} /> : index + 1}
                </span>
                <span className="gt-stepper__text">
                  <span className="gt-visually-hidden">Step {index + 1}: </span>
                  <span className="gt-stepper__label">{step.label}</span>
                  <span className="gt-visually-hidden">
                    {', '}{isCurrent && state === 'error' ? 'current step, ' : ''}{stateText[state]}
                    {step.optional ? ' (optional)' : ''}
                  </span>
                  {step.optional && <span className="gt-stepper__optional" aria-hidden="true">Optional</span>}
                </span>
              </>
            );

            return (
              <li key={step.id ?? index} className={`gt-stepper__step gt-stepper__step--${state}`} aria-current={isCurrent ? 'step' : undefined}>
                {canReturn && onStepClick ? (
                  <button type="button" className="gt-stepper__hit" onClick={() => onStepClick(step.id ?? index, index)}>
                    {content}
                  </button>
                ) : <span className="gt-stepper__static">{content}</span>}
              </li>
            );
          })}
        </ol>
      )}
      <div className="gt-stepper__compact">
        <p className="gt-stepper__compact-text">
          <span className="gt-stepper__compact-step">
            <span>Step <b>{current + 1}</b> of {steps.length} · </span>
            <b className="gt-stepper__label">{currentStep.label}</b>
            {currentStep.optional && <span> (optional)</span>}
          </span>
          {errorCount > 0 && (
            <span className="gt-stepper__compact-error">
              {' · '}{errorCount} {errorCount === 1 ? 'step has' : 'steps have'} errors
            </span>
          )}
        </p>
        <ProgressBar inline decorative value={current + 1} max={steps.length} />
      </div>
    </nav>
  );
}
