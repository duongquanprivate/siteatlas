"use client";
import { PAGE_TYPE_LABEL } from "../lib/page-types";
import { imageUrl } from "../lib/supabase";
import Icon from "./admin/Icon";
import type { PageItem } from "./PageGrid";
const inPool = (path: string | null | undefined, pool: string) =>
  path ? path.replace(/^(unqualified|qualified)\//, `${pool}/`) : null;
/** Thẻ gọn: chỉ thông tin chính (ảnh, tên, đường dẫn, loại, trạng thái). Mọi thao tác nằm trong popup khi bấm vào thẻ. */
export default function ReviewCard({ page: p, showSite = true, onOpen }: { page: PageItem; showSite?: boolean; onOpen: () => void }) {
  const pool = p.pool ?? "unqualified";
  const desk = inPool(p.screenshot_path, pool);
  const u = new URL(p.url);
  const path = u.pathname === "/" ? "Trang chủ" : u.pathname;
  const state = u.hash.startsWith("#state-");
  const title = showSite && p.site ? p.site.title : p.title || path;
  const type = p.page_type ? PAGE_TYPE_LABEL[p.page_type] : null;
  return (
    <button type="button" className={`adm-card pc pool-${pool}`} onClick={onOpen} aria-label={`Xem nhanh ${title} ${path}`}>
      <span className="adm-card-media">
        {desk ? <img src={imageUrl(desk)} alt="" loading="lazy" /> : <span className="noimg">Chưa có ảnh</span>}
        <span className="pc-hint"><Icon name="expand" size={14} />Xem nhanh</span>
        {state && <span className="pc-state">Trạng thái UI</span>}
      </span>
      <span className="pc-body">
        <b className="pc-title">{title}</b>
        <span className="pc-line">
          <span className="pc-path">{path}{type ? ` · ${type}` : ""}</span>
          <span className={`pc-status ${pool}`}><i />{pool === "qualified" ? "Đã duyệt" : "Chờ duyệt"}</span>
        </span>
      </span>
    </button>
  );
}
