"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { deletePage, reviewPage, setPageType, type Pool } from "../../app/admin/review-actions";
import { PAGE_TYPES, PAGE_TYPE_LABEL, suggestPageType } from "../../lib/page-types";
import { recaptureUrl } from "../../lib/recapture";
import { imageUrl } from "../../lib/supabase";
import type { PageItem } from "../PageGrid";
import DownloadMenu from "./DownloadMenu";
import Icon from "./Icon";
const inPool = (path: string | null | undefined, pool: string) =>
  path ? path.replace(/^(unqualified|qualified)\//, `${pool}/`) : null;
/**
 * Popup xem nhanh một trang: ảnh lớn (desktop / mobile) bên trái, thông tin và hành động bên phải.
 * Hành động chính (Duyệt hoặc Trả về, Xoá) nằm nổi bật; việc phụ (loại trang, xem section, tải ảnh, chụp lại) gom bên dưới.
 * Mũi tên hoặc phím ←/→ lướt qua các trang khác trong danh sách, Esc để đóng.
 */
export default function PageModal({ page: p, index, total, review, showSite, onClose, onNav, onPatch }: {
  page: PageItem; index: number; total: number; review: boolean; showSite: boolean;
  onClose: () => void; onNav: (delta: -1 | 1) => void;
  onPatch: (id: number, patch: { pool?: Pool; page_type?: string | null; gone?: boolean }) => void;
}) {
  const pool = (p.pool ?? "unqualified") as Pool;
  const desk = inPool(p.screenshot_path, pool);
  const mob = inPool(p.mobile_path, pool);
  const [view, setView] = useState<"desktop" | "mobile">("desktop");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const u = new URL(p.url);
  const path = u.pathname === "/" ? "Trang chủ" : u.pathname;
  const state = u.hash.startsWith("#state-");
  const suggested = suggestPageType(p.url);
  const shown = view === "mobile" && mob ? mob : desk;
  // Đổi trang thì đặt lại phần hiển thị riêng của trang trước
  useEffect(() => { setView("desktop"); setMsg(null); setConfirmDel(false); box.current?.querySelector(".pm-scroll")?.scrollTo(0, 0); }, [p.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") { e.preventDefault(); onNav(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); onNav(1); }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";          // không cuộn trang phía sau khi popup đang mở
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, onNav]);
  useEffect(() => { box.current?.querySelector<HTMLElement>(".pm-primary button")?.focus(); }, [p.id]);
  const run = (key: string, fn: () => Promise<void>) => { setBusy(key); setMsg(null); start(async () => { await fn(); setBusy(null); }); };
  const changePool = (to: Pool) => run(to, async () => {
    const type = p.page_type || suggested || "";           // chưa phân loại thì dùng gợi ý từ URL
    const r = await reviewPage(p.id, to, type);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    onPatch(p.id, { pool: r.pool, page_type: r.pageType });
    setMsg({ ok: true, text: to === "qualified" ? "Đã duyệt" : "Đã trả về chờ duyệt" });
    if (to === "qualified" && index + 1 < total) onNav(1);   // duyệt liên tục: sang trang kế
  });
  const changeType = (value: string) => run("type", async () => {
    const r = await setPageType(p.id, value);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    onPatch(p.id, { page_type: r.pageType });
    setMsg({ ok: true, text: r.pageType ? `Đã lưu loại: ${PAGE_TYPE_LABEL[r.pageType]}` : "Đã bỏ loại trang" });
  });
  const remove = () => {
    if (!confirmDel) { setConfirmDel(true); setTimeout(() => setConfirmDel(false), 4000); return; }
    setConfirmDel(false);
    run("delete", async () => {
      const r = await deletePage(p.id);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      if (index + 1 < total) onNav(1); else if (index > 0) onNav(-1); else onClose();
      onPatch(p.id, { gone: true });
    });
  };
  return (
    <div className="pm" role="dialog" aria-modal="true" aria-label={`Xem nhanh ${p.title ?? path}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pm-box" ref={box}>
        <button type="button" className="pm-x" onClick={onClose} aria-label="Đóng (Esc)"><Icon name="x" size={18} /></button>
        <section className="pm-view">
          <div className="pm-bar">
            {mob ? (
              <div className="pm-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={view === "desktop"} className={view === "desktop" ? "on" : ""} onClick={() => setView("desktop")}>Desktop</button>
                <button type="button" role="tab" aria-selected={view === "mobile"} className={view === "mobile" ? "on" : ""} onClick={() => setView("mobile")}>Mobile</button>
              </div>
            ) : <span />}
            <span className="pm-count">{index + 1} / {total}</span>
          </div>
          <div className={`pm-scroll v-${view === "mobile" && mob ? "mobile" : "desktop"}`}>
            {shown ? <img key={shown} src={imageUrl(shown)} alt={p.title ?? p.url} /> : <div className="pm-none">Chưa có ảnh</div>}
          </div>
          <button type="button" className="pm-nav prev" onClick={() => onNav(-1)} disabled={index === 0} aria-label="Trang trước (←)"><Icon name="back" size={20} /></button>
          <button type="button" className="pm-nav next" onClick={() => onNav(1)} disabled={index + 1 >= total} aria-label="Trang sau (→)"><Icon name="arrow" size={20} /></button>
        </section>
        <aside className="pm-side">
          <header>
            <div className="pm-flags">
              <span className={`pc-status ${pool}`}><i />{pool === "qualified" ? "Đã duyệt" : "Chờ duyệt"}</span>
              {state && <span className="adm-chip">Trạng thái UI</span>}
              {p.found_by === "simulator" && <span className="adm-chip"><Icon name="sparkle" size={11} />AI</span>}
              {p.found_by === "extension" && <span className="adm-chip">Extension</span>}
            </div>
            <h2>{showSite && p.site ? p.site.title : p.title || path}</h2>
            <a href={p.url} target="_blank" rel="noreferrer" className="pm-path" title={p.url}>{path}<Icon name="external" size={13} /></a>
            {showSite && p.site && p.title && <p className="pm-sub">{p.title}</p>}
          </header>
          {review && (
            <div className="pm-primary">
              {pool !== "qualified"
                ? <button type="button" className="adm-btn primary lg" disabled={busy !== null} onClick={() => changePool("qualified")}><Icon name="check" size={16} />{busy === "qualified" ? "Đang lưu…" : "Duyệt"}</button>
                : <button type="button" className="adm-btn lg" disabled={busy !== null} onClick={() => changePool("unqualified")}><Icon name="undo" size={16} />{busy === "unqualified" ? "Đang lưu…" : "Trả về chờ duyệt"}</button>}
              <button type="button" className={`adm-btn lg del ${confirmDel ? "danger" : ""}`} disabled={busy !== null} onClick={remove}
                aria-label={confirmDel ? "Chạm lần nữa để xoá hẳn" : "Xoá ảnh"}>
                <Icon name="trash" size={16} />{busy === "delete" ? "Đang xoá…" : confirmDel ? "Chạm lại để xoá" : "Xoá"}
              </button>
            </div>
          )}
          {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
          {review && (
            <label className="pm-field">Loại trang
              <select value={p.page_type ?? ""} disabled={busy !== null} onChange={(e) => changeType(e.target.value)}>
                <option value="">{suggested ? `Chưa chọn (gợi ý: ${PAGE_TYPE_LABEL[suggested]})` : "Chưa chọn"}</option>
                {PAGE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          )}
          <ul className="pm-more">
            <li><Link href={`/admin/pages/${p.id}`}><Icon name="images" size={15} />Xem từng section</Link></li>
            <li><DownloadMenu variant="card" url={p.url} desktopPath={desk} mobilePath={mob} /></li>
            {!state && <li><a href={recaptureUrl(p)} target="_blank" rel="noreferrer" title="Mở trang trong tab mới, extension tự chụp lại từng section"><Icon name="refresh" size={15} />Chụp lại section</a></li>}
            {review && pool === "unqualified" && <li><Link href={`/admin/pool/review?start=${p.id}`}><Icon name="expand" size={15} />Mở trong Duyệt nhanh</Link></li>}
          </ul>
          <p className="pm-hint">← → chuyển trang · Esc đóng</p>
        </aside>
      </div>
    </div>
  );
}
