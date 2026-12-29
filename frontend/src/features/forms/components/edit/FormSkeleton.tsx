import { Skeleton } from '@components/Skeleton/Skeleton';

/** The page's shape while a form loads. */
export function FormSkeleton() {
  return (
    <div className="fb-skeleton" aria-busy="true">
      <Skeleton width={260} height={30} />
      <Skeleton width={340} height={14} />
      {[0, 1, 2].map((i) => <Skeleton key={i} height={120} radius={10} />)}
    </div>
  );
}
