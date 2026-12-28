import { Layers } from '@components/SwapLabel/layers';

interface Props {
  /** What the field's `aria-describedby` names: on the line from the first frame, whatever it says. */
  id: string;
  /** The line says what is wrong. @default false */
  error?: boolean;
  /** The words, which name the line: others crossfade with them. */
  children: string;
}

/** The hint under a plain field of the task editor. It and the error that takes its place crossfade, as FieldShell's do. */
export default function HintLine({ id, error = false, children }: Props) {
  return (
    <div className="task-editor__hint-line" id={id}>
      <Layers as="div" name={`${error} ${children}`}>
        <span className={`task-editor__hint${error ? ' task-editor__hint--error' : ''}`}>{children}</span>
      </Layers>
    </div>
  );
}
