import { EmptyState, NoClassSelected } from '@components/EmptyState/EmptyState';
import { useClass } from '@/lib/classContext';
import { openClassSelector } from '@/lib/openClassSelector';
import { FormSkeleton } from '../components/edit/FormSkeleton';
import { StudentGuide } from '../components/edit/StudentGuide';
import { useReviewGuide } from '../hooks/useReviewGuide';
import '../components/review/review.scss';

/** "How you'll be reviewed" (`/app/review-guide`): what the selected class's instructor wrote for its teams. */
export default function ReviewGuidePage() {
  const { selectedClass } = useClass();
  const { status, guide, retry } = useReviewGuide(selectedClass?.id);

  let content = <StudentGuide guide={guide} />;
  if (!selectedClass) content = <NoClassSelected onSelectClass={openClassSelector} />;
  else if (status === 'loading') content = <FormSkeleton />;
  else if (status === 'error') {
    content = <EmptyState variant="error" titleAs="h2" title="This page could not be loaded" onRetry={retry} />;
  }
  return <div className="fb-guide-page">{content}</div>;
}
