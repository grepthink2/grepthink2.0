import { GitPullRequest } from 'lucide-react';

interface StagePrProps {
  label: string;
  state: 'merged' | 'open';
}

/** A task's pull-request chip, with its state in words. Styled in Spotlight.scss. */
export default function StagePr({ label, state }: StagePrProps) {
  return (
    <span className={`stage-pr stage-pr--${state}`}>
      <GitPullRequest size={11} strokeWidth={2.5} />
      {label} {state}
    </span>
  );
}
