import { lazy, Suspense, useEffect, useRef } from 'react';
import { RotateCw } from 'lucide-react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import type { AnswerErrors, AnswerMap, Block } from '@features/forms/model/types';
import type { DescriptionMode } from '../../hooks/useProjectDescription';

const DescriptionPrompts = lazy(() => import('@features/forms/components/describe/DescriptionPrompts'));

interface DescriptionEditorProps {
  mode: DescriptionMode;
  onMode: (mode: DescriptionMode) => void;
  onClear: () => void;
  /** The prompts of the class's template. */
  blocks: Block[];
  values: AnswerMap;
  onChange: (values: AnswerMap) => void;
  markdown: string;
  onMarkdown: (markdown: string) => void;
  /** Messages by a prompt's id. */
  errors: AnswerErrors;
  /** Create Project stopped on `errors`: the first of them takes focus, once. */
  focusError: boolean;
  onErrorFocused: () => void;
  /** Whether the template is there. */
  status: 'loading' | 'ready' | 'error';
  onRetry: () => void;
  /** What was typed for another class is here as Markdown. */
  carriedOver: boolean;
  /** The class instructor's way to the template. */
  canEditTemplate: boolean;
}

const MODES: { value: DescriptionMode; label: string }[] = [{ value: 'template', label: 'Template' }, { value: 'markdown', label: 'Markdown' }];

/** Where a prompt's answer goes in the Markdown, and what a Choice takes. */
function placeOf(b: Block): string | null {
  if (b.kind === 'section' || b.kind === 'text' || b.kind === 'evidence') return null;
  const options = b.kind === 'choice' ? b.options.map((o) => o.label).join(', ') : '';
  return `“#### ${b.question}”${options ? ` (${b.multiple ? 'any of' : 'one of'}: ${options})` : ''}`;
}

const PromptsSkeleton = () => (
  <div className="create-project__prompts-loading" role="status" aria-label="Loading the template">
    {[0, 1, 2].map((i) => <Skeleton key={i} height={84} radius={10} />)}
  </div>
);

/** The Project Description section: the template's prompts, or the whole text as Markdown. */
export default function DescriptionEditor({
  mode, onMode, onClear, blocks, values, onChange, markdown, onMarkdown, errors, focusError, onErrorFocused, status, onRetry, carriedOver, canEditTemplate,
}: DescriptionEditorProps) {
  const section = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusError) return;
    const marked = [...(section.current?.querySelectorAll('.fb-input') ?? [])].find((el) => el.querySelector('[aria-invalid="true"], .fb-error'));
    (marked ?? section.current)?.querySelector<HTMLElement>('input, textarea')?.focus();
    onErrorFocused();
  }, [focusError, onErrorFocused]);
  const wanted = blocks.filter((b) => errors[b.id]).map(placeOf).filter((place) => place !== null);
  const inMarkdown = mode === 'markdown';

  return (
    <div className="create-project__left-column">
      <div ref={section} className="create-project__section create-project__description-section">
        <div className="create-project__section-header">
          <h2>Project Description</h2>
          <div className="create-project__mode-toggle-wrapper">
            {canEditTemplate ? (
              // A new tab, so that a project half filled in stays as it is.
              <Button size="sm" variant="ghost" to="/app/forms/project" target="_blank" aria-label="Edit template (opens in a new tab)">
                Edit template
              </Button>
            ) : null}
            <button
              type="button"
              className="create-project__refresh-description"
              onClick={onClear}
              aria-label="Clear project description"
              title="Clear project description"
            >
              <RotateCw size={18} />
            </button>
            <div className="create-project__mode-toggle">
              {MODES.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  className={`create-project__mode-button ${mode === value ? 'active' : ''}`}
                  aria-pressed={mode === value}
                  // Without the prompts, going to them would drop the text.
                  disabled={value === 'template' && inMarkdown && status !== 'ready'}
                  onClick={() => onMode(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <Alert
          open={status === 'error'}
          tone="error"
          className="create-project__description-alert"
          actions={<Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}
        >
          The template did not load. You can still write the description in Markdown.
        </Alert>
        <Alert open={carriedOver && inMarkdown} tone="info" className="create-project__description-alert">
          This class has other prompts. What you wrote is here as Markdown.
        </Alert>
        <Alert open={inMarkdown && wanted.length > 0} tone="error" className="create-project__description-alert" title="Some prompts need an answer">
          Write one under {wanted.length > 1 ? 'each of these headings' : 'this heading'}: {wanted.join(', ')}.
        </Alert>

        {inMarkdown ? (
          <div className="create-project__markdown-editor">
            <textarea
              className="create-project__textarea create-project__textarea--markdown"
              aria-label="Project description in Markdown"
              aria-invalid={wanted.length > 0 || undefined}
              placeholder="Enter your project description in Markdown format..."
              value={markdown}
              onChange={(e) => onMarkdown(e.target.value)}
              rows={15}
            />
            <p className="create-project__hint">Markdown supported: headings, lists, tables, code and links.</p>
          </div>
        ) : (
          <Suspense fallback={<PromptsSkeleton />}>
            {status === 'ready'
              ? <DescriptionPrompts blocks={blocks} values={values} onChange={onChange} errors={errors} />
              : <PromptsSkeleton />}
          </Suspense>
        )}
      </div>
    </div>
  );
}
