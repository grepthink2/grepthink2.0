import { CircleAlert } from 'lucide-react';

/** What is wrong with an answer that has no field of its own to say it: a Choice, or a whole question. */
export function FieldError({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} className="fb-error">
      <CircleAlert size={14} aria-hidden="true" />
      {children}
    </p>
  );
}
