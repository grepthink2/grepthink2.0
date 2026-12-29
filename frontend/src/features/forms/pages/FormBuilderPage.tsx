import { useParams } from 'react-router-dom';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { useClass } from '@/lib/classContext';
import { useSchoolTimezone } from '@/lib/institutions';
import type { CreateFormInput } from '@/lib/api';
import { datesLine } from '../components/edit/dates';
import { FormSkeleton } from '../components/edit/FormSkeleton';
import { FormWorkspace } from '../components/edit/FormWorkspace';
import { Start, type StartChoice } from '../components/edit/Start';
import { useClassTeams } from '../hooks/useClassTeams';
import { useFormEntry } from '../hooks/useFormEntry';
import '../components/edit/forms.scss';

function bodyOf({ from, id = '', blocks = [] }: StartChoice): CreateFormInput['start'] {
  if (from === 'outline') return { from, blocks };
  return from === 'blank' ? { from } : { from, id };
}

/**
 * The form builder: the selected class's final review form (`/app/forms/review`), or one assignment's form
 * (`/app/forms/assignment/:assignmentId`). It shows where a form can start while there is none. The route guard keeps
 * it to the class instructor.
 */
export default function FormBuilderPage() {
  const { assignmentId = null } = useParams<{ assignmentId: string }>();
  const { selectedClass } = useClass();
  const zone = useSchoolTimezone(selectedClass?.institution_id);
  const classId = selectedClass?.id ?? null;
  const entry = useFormEntry(classId, assignmentId);
  const classTeams = useClassTeams(classId);
  const use = assignmentId ? 'assignment' : 'final_review';
  const { assignment } = entry;

  let content;
  if (entry.loading) content = <FormSkeleton />;
  else if (entry.error) {
    content = <EmptyState variant="error" titleAs="h2" title="The form could not be loaded" description={entry.error} onRetry={entry.reload} />;
  } else if (!entry.formId) {
    content = (
      <Start
        use={use}
        starts={entry.starts}
        busy={entry.creating}
        error={entry.createError}
        onPick={(start, title) => {
          // An assignment's form that begins from nothing is named after the assignment, which the server knows.
          const named = use === 'final_review' || start.from === 'template' || start.from === 'form';
          void entry.create(bodyOf(start), named ? title : undefined);
        }}
      />
    );
  } else {
    content = (
      <FormWorkspace
        key={entry.formId}
        formId={entry.formId}
        use={use}
        classLine={[selectedClass?.name, selectedClass?.term].filter(Boolean).join(' · ')}
        classTeams={classTeams}
        assignment={assignment ? { id: assignment.id, published: assignment.status === 'publish', dates: datesLine(assignment, zone) } : null}
        onAssignmentPublished={entry.setAssignmentPublished}
      />
    );
  }
  return <div className="fb">{content}</div>;
}
