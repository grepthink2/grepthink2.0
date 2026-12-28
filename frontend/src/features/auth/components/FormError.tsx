import { useState } from 'react';
import { Fold } from '@/components/Fold/Fold';
import './FormError.scss';

/** One failure. A new object is a new failure, even with the words of the last one. */
export interface FormFailure {
  message: string;
}

/**
 * The error above a sign-in form's fields: it folds in and out, its gap with it. Render it always, with `null` for no
 * error. Each failure is an alert of its own, so the same words twice in a row are announced twice.
 */
export function FormError({ failure }: { failure: FormFailure | null }) {
  const [last, setLast] = useState(failure);
  const [count, setCount] = useState(0);
  if (failure !== last) {
    setLast(failure);
    if (failure) setCount(count + 1);
  }
  return (
    <Fold open={failure !== null}>
      {failure && (
        <div key={count} className="auth-form-error">
          <p className="auth-form-error__text" role="alert">{failure.message}</p>
        </div>
      )}
    </Fold>
  );
}
