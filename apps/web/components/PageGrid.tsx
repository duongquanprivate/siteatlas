"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Pool } from "../app/admin/review-actions";
import PageModal from "./admin/PageModal";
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
type Local = Partial<{ pool: Pool; page_type: string | null }> & { gone?: boolean };
/**
 * Lưới ảnh gọn: mỗi thẻ chỉ có ảnh, tên, đường dẫn, trạng thái. Bấm vào thẻ mở popup xem trước và quyết định hành động.
 * Thay đổi (duyệt, đổi loại, xoá) được áp ngay trên màn hình; khi dữ liệu thật về thì bỏ phần ghi đè đã trùng khớp.
 */
export default function PageGrid({ pages, review = true, showSite = true }: { pages: PageItem[]; review?: boolean; showSite?: boolean }) {
  const [local, setLocal] = useState<Record<number, Local>>({});
  const [openId, setOpenId] = useState<number | null>(null);
  const list = useMemo(
    () => pages.filter((p) => !local[p.id]?.gone).map((p) => ({ ...p, ...local[p.id], gone: undefined } as PageItem)),
    [pages, local],
  );
  // Dữ liệu thật đã khớp phần ghi đè thì bỏ ghi đè đi, để thay đổi từ máy khác (realtime) hiện lên đúng
  useEffect(() => {
    setLocal((prev) => {
      let changed = false;
      const next: Record<number, Local> = {};
      for (const [k, v] of Object.entries(prev)) {
        const p = pages.find((x) => x.id === Number(k));
        if (!p) { changed = true; continue; }                       // trang đã biến mất khỏi dữ liệu thật
        const keep: Local = { ...v };
        if (v.pool !== undefined && v.pool === p.pool) delete keep.pool;
        if (v.page_type !== undefined && (v.page_type ?? null) === (p.page_type ?? null)) delete keep.page_type;
        if (Object.keys(keep).length !== Object.keys(v).length) changed = true;
        if (Object.keys(keep).length) next[Number(k)] = keep;
      }
      return changed ? next : prev;
    });
  }, [pages]);
  const idx = openId === null ? -1 : list.findIndex((p) => p.id === openId);
  useEffect(() => { if (openId !== null && idx < 0) setOpenId(null); }, [openId, idx]);   // trang đang mở bị xoá/biến mất
  const patch = useCallback((id: number, p: Local) => setLocal((l) => ({ ...l, [id]: { ...l[id], ...p } })), []);
  if (pages.length === 0) {
    return <div className="adm-emptybox"><b>Không có ảnh nào ở đây</b><span>Chạy crawler hoặc simulator để thêm ảnh vào pool.</span></div>;
  }
  return (
    <>
      <div className="adm-grid">
        {list.map((p) => <ReviewCard key={p.id} page={p} showSite={showSite} onOpen={() => setOpenId(p.id)} />)}
      </div>
      {idx >= 0 && (
        <PageModal
          page={list[idx]} index={idx} total={list.length} review={review} showSite={showSite}
          onClose={() => setOpenId(null)}
          onNav={(d) => { const n = list[idx + d]; if (n) setOpenId(n.id); }}
          onPatch={patch}
        />
      )}
    </>
  );
}
