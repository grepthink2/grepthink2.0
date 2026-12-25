import { GitPullRequest, X } from 'lucide-react';

interface StagePrProps {
  label: string;
  state: 'merged' | 'open' | 'failed';
}

/** A task's pull-request chip, with its state in words. Styled in Spotlight.scss. */
export default function StagePr({ label, state }: StagePrProps) {
  const failed = state === 'failed';
  const Icon = failed ? X : GitPullRequest;
  return (
    <span className={`stage-pr stage-pr--${state}`}>
      <Icon size={11} strokeWidth={2.5} />
      {label} {failed ? 'checks failed' : state}
    </span>
  );
}
