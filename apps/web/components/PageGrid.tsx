import Link from "next/link";
import { imageUrl } from "../lib/supabase";
import { PAGE_TYPES, PAGE_TYPE_LABEL } from "../lib/page-types";
import { reviewPage, setPageType } from "../app/admin/review-actions";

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

const POOL_LABEL: Record<string, string> = { unqualified: "Chờ duyệt", qualified: "Đã duyệt", rejected: "Đã loại" };

function pathLabel(url: string) {
  const u = new URL(url);
  return u.pathname + (u.hash.startsWith("#state-") ? ` (trạng thái)` : "");
}

export default function PageGrid({ pages, review = true }: { pages: PageItem[]; review?: boolean }) {
  if (pages.length === 0) return <p className="muted">Chưa có trang nào.</p>;
  return (
    <div className="shots">
      {pages.map((p) => (
        <figure key={p.id} className={`shot pool-${p.pool ?? "unqualified"}`}>
          <div className="thumbs">
            <a href={p.screenshot_path ? imageUrl(p.screenshot_path) : p.url} target="_blank" rel="noreferrer" className="desk">
              {p.screenshot_path
                ? <img src={imageUrl(p.screenshot_path)} alt={p.title ?? p.url} loading="lazy" />
                : <div className="noimg">Chưa có ảnh</div>}
            </a>
            {p.mobile_path && (
              <a href={imageUrl(p.mobile_path)} target="_blank" rel="noreferrer" className="mob" title="Ảnh mobile">
                <img src={imageUrl(p.mobile_path)} alt="" loading="lazy" />
              </a>
            )}
          </div>
          <figcaption>
            {p.site && <Link href={`/admin/sites/${p.site.id}`} className="site">{p.site.title}</Link>}
            <a href={p.url} target="_blank" rel="noreferrer" className="muted path" title={p.title ?? ""}>{pathLabel(p.url)}</a>
            <span className="tags">
              {p.pool && <span className={`badge ${p.pool}`}>{POOL_LABEL[p.pool]}</span>}
              {p.page_type && <span className="badge">{PAGE_TYPE_LABEL[p.page_type] ?? p.page_type}</span>}
              {p.found_by === "simulator" && <span className="badge">AI</span>}
            </span>
            {review && (
              <form action={setPageType} className="review">
                <input type="hidden" name="id" value={p.id} />
                <select name="page_type" defaultValue={p.page_type ?? ""} aria-label="Loại trang">
                  <option value="">— Loại trang —</option>
                  {PAGE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <div className="btns">
                  {p.pool !== "qualified" && <button formAction={reviewPage.bind(null, "qualified")} className="btn sm ok">Duyệt</button>}
                  {p.pool !== "rejected" && <button formAction={reviewPage.bind(null, "rejected")} className="btn sm ghost">Loại</button>}
                  {p.pool !== "unqualified" && <button formAction={reviewPage.bind(null, "unqualified")} className="btn sm ghost">Trả về pool</button>}
                  <button formAction={setPageType} className="btn sm ghost" title="Chỉ lưu loại trang">Lưu loại</button>
                </div>
              </form>
            )}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
