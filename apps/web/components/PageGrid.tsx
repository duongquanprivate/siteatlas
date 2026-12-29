import ReviewCard from "./ReviewCard";

export interface PageItem {
  id: number;
  url: string;
  title: string | null;
  screenshot_path: string | null;
  mobile_path?: string | null;
  pool?: string;
  page_type?: string | null;
  found_by?: string;
  site?: { id: number; title: string } | null;
}

export default function PageGrid({ pages, review = true }: { pages: PageItem[]; review?: boolean }) {
  if (pages.length === 0) return <p className="muted">Chưa có trang nào.</p>;
  return (
    <div className="shots">
      {pages.map((p) => <ReviewCard key={p.id} page={p} review={review} />)}
    </div>
  );
}
