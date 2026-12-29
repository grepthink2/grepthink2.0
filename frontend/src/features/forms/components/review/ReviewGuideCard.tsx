import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { useClass } from '@/lib/classContext';
import { useReviewGuide } from '../../hooks/useReviewGuide';
import './review.scss';

/** On a team's page, for its members: the way to "How you'll be reviewed". Nothing while there is nothing to read. */
export default function ReviewGuideCard({ classId }: { classId: string }) {
  const { guide } = useReviewGuide(classId);
  const { selectedClass, classes, setSelectedClass } = useClass();
  if (!guide) return null;
  // The page reads the selected class, and a team's page can be open while another one is.
  const openClass = () => {
    const own = classes.find((c) => c.id === classId);
    if (own && selectedClass?.id !== classId) setSelectedClass(own);
  };
  return (
    <Card className="fb-guide-card" title="How you’ll be reviewed" divided={false}>
      <div>
        <p>Your instructor wrote what the review looks at.</p>
        <Button to="/app/review-guide" size="sm" variant="outline" onClick={openClass}>Read it</Button>
      </div>
    </Card>
  );
}
