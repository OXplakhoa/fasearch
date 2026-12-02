import { DetailBackLink, DetailSkeleton } from "./detail-skeleton";

export default function Loading() {
  return (
    <div className="catPage">
      <div className="cat-content cat-detail-content">
        <DetailBackLink />
        <DetailSkeleton />
      </div>
    </div>
  );
}
