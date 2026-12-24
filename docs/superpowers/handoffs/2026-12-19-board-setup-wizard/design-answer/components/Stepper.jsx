import React from 'react';
import { Icon } from '@gt/kit';

const STATE_TEXT = { done: 'completed', error: 'has errors', current: 'current step', upcoming: 'not started', visited: 'visited, not complete' };

/**
 * Stepper — a flow's steps as an ordered list inside a <nav> (the TSR round's spec, plus two things
 * the Wizard needs: a step's `optional` mark and the `visited` state).
 *
 * Each step is upcoming, current, visited, done or error. Done shows a check and error an alert mark,
 * and every label carries visually hidden text, so state is never colour alone. With `onStepClick`,
 * every step but the current one and the upcoming ones is a button to that step. It collapses to
 * "Step 2 of 4 · Rate teammates" over a meter under 768px, or at any width with `compact`.
 */
export function Stepper({ steps = [], current = 0, onStepClick, compact = false, ariaLabel = 'Progress', className = '' }) {
  const stateOf = (s, i) => s.state || (i < current ? 'done' : i === current ? 'current' : 'upcoming');
  const cur = steps[current];
  const pct = steps.length ? Math.round(((current + 1) / steps.length) * 100) : 0;
  const errors = steps.filter((s, i) => stateOf(s, i) === 'error' && i !== current).length;
  return (
    <nav className={['gt-stepper', compact && 'gt-stepper--compact', className].filter(Boolean).join(' ')} aria-label={ariaLabel}>
      <ol className="gt-stepper__list">
        {steps.map((s, i) => {
          const st = i === current ? 'current' : stateOf(s, i);
          const shown = i === current && s.state === 'error' ? 'error' : st;
          const clickable = onStepClick && i !== current && st !== 'upcoming';
          const inner = (
            <>
              <span className="gt-stepper__marker" aria-hidden="true">
                {shown === 'done' ? <Icon name="Check" size={14} strokeWidth={2.6} /> : shown === 'error' ? <Icon name="CircleAlert" size={14} strokeWidth={2.4} /> : i + 1}
              </span>
              <span className="gt-stepper__text">
                <span className="gt-stepper__label">
                  <span className="gt-visually-hidden">Step {i + 1}: </span>{s.label}
                  <span className="gt-visually-hidden">, {i === current ? STATE_TEXT.current : STATE_TEXT[st]}{i === current && s.state === 'error' ? ', has errors' : ''}</span>
                </span>
                {s.optional ? <span className="gt-stepper__optional">Optional</span> : null}
              </span>
            </>
          );
          return (
            <li key={s.id ?? i} className={`gt-stepper__step gt-stepper__step--${shown}`} aria-current={i === current ? 'step' : undefined}>
              {clickable
                ? <button type="button" className="gt-stepper__hit" onClick={() => onStepClick(s.id ?? i, i)}>{inner}</button>
                : <span className="gt-stepper__static">{inner}</span>}
            </li>
          );
        })}
      </ol>
      <div className="gt-stepper__compact">
        <p className="gt-stepper__compact-text">
          Step <b>{current + 1}</b> of {steps.length}{cur ? <> · <b>{cur.label}</b>{cur.optional ? ' (optional)' : ''}</> : null}
          {errors ? <span className="gt-stepper__compact-error"> · {errors} {errors === 1 ? 'step has' : 'steps have'} errors</span> : null}
        </p>
        <div className="gt-progress gt-progress--inline" aria-hidden="true"><div className="gt-progress__track"><div className="gt-progress__fill gt-progress__fill--primary" style={{ width: `${pct}%` }} /></div></div>
      </div>
    </nav>
  );
}
