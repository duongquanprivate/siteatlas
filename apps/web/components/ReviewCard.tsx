"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { deletePage, reviewPage, setPageType, type Pool, type ReviewResult } from "../app/admin/review-actions";
import { PAGE_TYPES, PAGE_TYPE_LABEL } from "../lib/page-types";
import { imageUrl } from "../lib/supabase";
import Icon from "./admin/Icon";
import DownloadMenu from "./admin/DownloadMenu";
import type { PageItem } from "./PageGrid";

const POOL_LABEL: Record<Pool, string> = { unqualified: "Chờ duyệt", qualified: "Đã duyệt", rejected: "Đã loại" };
const DONE_MSG: Record<Pool, string> = { qualified: "Đã duyệt", rejected: "Đã loại", unqualified: "Đã trả về pool" };

const inPool = (path: string | null | undefined, pool: Pool) =>
  path ? path.replace(/^(unqualified|qualified|rejected)\//, `${pool}/`) : null;

/** URL mở tab mới để extension tự chụp lại và cập nhật đúng trang này. */
export const recaptureUrl = (p: { id: number; url: string }) => `${p.url.split("#")[0]}#siteatlas-recapture=${p.id}`;
function pathLabel(url: string) {
  const u = new URL(url);
  return { path: u.pathname === "/" ? "Trang chủ" : u.pathname, state: u.hash.startsWith("#state-") };
}

export default function ReviewCard({ page: p, review, showSite = true }: { page: PageItem; review: boolean; showSite?: boolean }) {
  const [pool, setPool] = useState<Pool>((p.pool ?? "unqualified") as Pool);
  const [type, setType] = useState(p.page_type ?? "");
  const [savedType, setSavedType] = useState(p.page_type ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleted, setDeleted] = useState(false);

  const run = (key: string, fn: () => Promise<ReviewResult>, okText: (r: Extract<ReviewResult, { ok: true }>) => string) => {
    setBusy(key);
    setMsg(null);
    start(async () => {
      const r = await fn();
      if (r.ok) {
        setPool(r.pool);
        setSavedType(r.pageType ?? "");
        setMsg({ ok: true, text: okText(r) });
      } else setMsg({ ok: false, text: r.error });
      setBusy(null);
    });
  };
  const changePool = (to: Pool) =>
    run(to, () => reviewPage(p.id, to, type), (r) => DONE_MSG[r.pool] + (r.pageType ? ` · ${PAGE_TYPE_LABEL[r.pageType]}` : ""));
  const saveType = () =>
    run("type", () => setPageType(p.id, type), (r) => (r.pageType ? `Đã lưu: ${PAGE_TYPE_LABEL[r.pageType]}` : "Đã bỏ loại trang"));

  // Xoá hẳn: chạm lần 1 để hỏi, lần 2 (trong 4 giây) để xoá
  const remove = () => {
    if (!confirmDel) {
      setConfirmDel(true);
      setTimeout(() => setConfirmDel(false), 4000);
      return;
    }
    setConfirmDel(false);
    setBusy("delete");
    setMsg(null);
    start(async () => {
      const r = await deletePage(p.id);
      if (r.ok) setDeleted(true);
      else setMsg({ ok: false, text: r.error });
      setBusy(null);
    });
  };

  const desk = inPool(p.screenshot_path, pool);
  const mob = inPool(p.mobile_path, pool);
  const { path, state } = pathLabel(p.url);
  const spin = (key: string) => busy === key;

  if (deleted) return null;

  return (
    <article className={`adm-card pool-${pool} ${pending ? "busy" : ""}`}>
      <div className="adm-card-media">
        {review && pool === "unqualified" ? (
          <Link href={`/admin/pool/review?start=${p.id}`} className="desk" title="Mở trong Duyệt nhanh">
            {desk ? <img src={imageUrl(desk)} alt={p.title ?? p.url} loading="lazy" /> : <div className="noimg">Chưa có ảnh</div>}
          </Link>
        ) : (
          <a href={desk ? imageUrl(desk) : p.url} target="_blank" rel="noreferrer" className="desk" title="Mở ảnh desktop">
            {desk ? <img src={imageUrl(desk)} alt={p.title ?? p.url} loading="lazy" /> : <div className="noimg">Chưa có ảnh</div>}
          </a>
        )}
        {mob && (
          <a href={imageUrl(mob)} target="_blank" rel="noreferrer" className="mob" title="Mở ảnh mobile">
            <img src={imageUrl(mob)} alt="" loading="lazy" />
          </a>
        )}
        <div className="adm-card-flags">
          {pool !== "unqualified" && <span className={`flag ${pool}`}>{POOL_LABEL[pool]}</span>}
          {state && <span className="flag">Trạng thái UI</span>}
          {p.found_by === "simulator" && <span className="flag ai"><Icon name="sparkle" size={11} />AI</span>}
          {p.found_by === "extension" && <span className="flag">Extension</span>}
        </div>
        {review && (
          <div className="adm-card-quick">
            {pool !== "qualified" && (
              <button type="button" className="q ok" disabled={pending} onClick={() => changePool("qualified")} title="Duyệt">
                <Icon name="check" size={15} />{spin("qualified") ? "Đang lưu…" : "Duyệt"}
              </button>
            )}
            {pool !== "unqualified" && (
              <button type="button" className="q" disabled={pending} onClick={() => changePool("unqualified")} title="Trả về pool">
                <Icon name="undo" size={15} />{spin("unqualified") ? "Đang lưu…" : "Trả về"}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="adm-card-body">
        <div className="adm-card-title">
          {showSite && p.site ? <Link href={`/admin/sites/${p.site.id}`}>{p.site.title}</Link> : <b>{p.title || path}</b>}
          <a href={p.url} target="_blank" rel="noreferrer" className="path" title={p.url}>{path}</a>
          <DownloadMenu url={p.url} desktopPath={desk} mobilePath={mob} />
          {!state && (
            <a href={recaptureUrl(p)} target="_blank" rel="noreferrer" className="adm-recap"
              title="Mở trang trong tab mới, extension tự chụp lại và cập nhật ảnh" aria-label="Chụp lại trang">
              <Icon name="refresh" size={14} />Chụp lại
            </a>
          )}
        </div>
        {review ? (
          <div className="adm-card-type">
            <select value={type} onChange={(e) => setType(e.target.value)} disabled={pending} aria-label="Loại trang"
              className={type ? "set" : ""}>
              <option value="">+ Loại trang</option>
              {PAGE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {type !== savedType && (
              <button type="button" className="adm-btn sm" disabled={pending} onClick={saveType}>{spin("type") ? "…" : "Lưu"}</button>
            )}
            <button type="button" className={`adm-del ${confirmDel ? "confirm" : ""}`} disabled={pending} onClick={remove}
              title="Xoá hẳn ảnh" aria-label={confirmDel ? "Chạm lần nữa để xoá hẳn" : "Xoá ảnh"}>
              <Icon name="trash" size={15} />{confirmDel && <span>Xoá hẳn?</span>}{spin("delete") && <span>Đang xoá…</span>}
            </button>
          </div>
        ) : savedType && <span className="adm-chip">{PAGE_TYPE_LABEL[savedType]}</span>}
        {msg && <p className={`adm-card-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
      </div>
    </article>
  );
}
