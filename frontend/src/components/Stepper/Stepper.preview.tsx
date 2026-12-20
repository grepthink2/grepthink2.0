import { useState } from 'react';
import type { PreviewMeta } from '@components/previewMeta';
import { Stepper, type StepperStep } from './Stepper';

export const meta: PreviewMeta = { group: 'Navigation', height: 220 };

const steps: StepperStep[] = [
  { id: 'estimates', label: 'Estimates' },
  { id: 'columns', label: 'Columns' },
  { id: 'repos', label: 'Repositories', state: 'visited', optional: true },
  { id: 'people', label: 'People', state: 'error' },
  { id: 'review', label: 'Review the project setup before submitting' },
];

export default function StepperPreview() {
  const [current, setCurrent] = useState(1);

  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">Steps with return navigation</p>
        <Stepper steps={steps} current={current} onStepClick={(_, index) => setCurrent(index)} />
      </section>
      <section className="ds-section">
        <p className="ds-caption">Compact summary with an optional step and an error</p>
        <Stepper steps={steps} current={2} compact ariaLabel="Board setup progress" />
      </section>
    </div>
  );
}
