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

export default function PageGrid({ pages, review = true, showSite = true }: { pages: PageItem[]; review?: boolean; showSite?: boolean }) {
  if (pages.length === 0) {
    return <div className="adm-emptybox"><b>Không có ảnh nào ở đây</b><span>Chạy crawler hoặc simulator để thêm ảnh vào pool.</span></div>;
  }
  return (
    <div className="adm-grid">
      {pages.map((p) => <ReviewCard key={p.id} page={p} review={review} showSite={showSite} />)}
    </div>
  );
}
