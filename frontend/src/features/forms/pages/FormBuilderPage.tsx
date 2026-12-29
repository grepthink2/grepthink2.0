import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { useClass } from '@/lib/classContext';
import { useSchoolTimezone } from '@/lib/institutions';
import type { CreateFormInput } from '@/lib/api';
import { NOUN } from '../model/labels';
import type { FormUse } from '../model/types';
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
 * The form builder: the selected class's final review form (`/app/forms/review`), its description template
 * (`/app/forms/project`), or one assignment's form (`/app/forms/assignment/:assignmentId`). It shows where a form can start while there is none. The route guard keeps
 * it to the class instructor.
 */
export default function FormBuilderPage({ use = 'final_review' }: { use?: FormUse }) {
  const { assignmentId = null } = useParams<{ assignmentId: string }>();
  const { selectedClass: picked, setSelectedClass } = useClass();
  // Another class can be picked with no change of address, which the leave guard would not see. So the page stays on its
  // class while something is not saved, and the form asks about it.
  const [shown, setShown] = useState(picked);
  const [dirty, setDirty] = useState(false);
  const switching = picked?.id !== shown?.id;
  if (switching && !dirty) setShown(picked);
  const selectedClass = switching && dirty ? shown : picked;
  const zone = useSchoolTimezone(selectedClass?.institution_id);
  const classId = selectedClass?.id ?? null;
  const entry = useFormEntry(classId, use, assignmentId);
  // A description template is shown with no team.
  const classTeams = useClassTeams(use === 'project_description' ? null : classId);
  const { assignment } = entry;

  let content;
  if (entry.loading) content = <FormSkeleton />;
  else if (entry.error) {
    content = <EmptyState variant="error" titleAs="h2" title={`The ${NOUN[use]} could not be loaded`} description={entry.error} onRetry={entry.reload} />;
  } else if (!entry.formId) {
    content = (
      <Start
        use={use}
        starts={entry.starts}
        busy={entry.creating}
        error={entry.createError}
        onPick={(start, title) => {
          // The server names an assignment's form after the assignment, and a description template, when they begin from nothing.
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
        onDirty={setDirty}
        leaving={switching && dirty ? { proceed: () => setShown(picked), stay: () => setSelectedClass(shown) } : null}
      />
    );
  }
  return <div className="fb">{content}</div>;
}
