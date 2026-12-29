"use client";
import { useState, useTransition } from "react";
import { reviewPage, setPageType, type Pool, type ReviewResult } from "../app/admin/review-actions";
import Link from "next/link";
import { PAGE_TYPES, PAGE_TYPE_LABEL } from "../lib/page-types";
import { imageUrl } from "../lib/supabase";
import type { PageItem } from "./PageGrid";

const POOL_LABEL: Record<Pool, string> = { unqualified: "Chờ duyệt", qualified: "Đã duyệt", rejected: "Đã loại" };
const DONE_MSG: Record<Pool, string> = { qualified: "Đã duyệt ✓", rejected: "Đã loại", unqualified: "Đã trả về pool" };

const inPool = (path: string | null | undefined, pool: Pool) =>
  path ? path.replace(/^(unqualified|qualified|rejected)\//, `${pool}/`) : null;

function pathLabel(url: string) {
  const u = new URL(url);
  return u.pathname + (u.hash.startsWith("#state-") ? " (trạng thái)" : "");
}

export default function ReviewCard({ page: p, review }: { page: PageItem; review: boolean }) {
  const id = p.id;
  const initialPool = (p.pool ?? "unqualified") as Pool;
  const initialType = p.page_type ?? null;
  const aiFound = p.found_by === "simulator";
  const [pool, setPool] = useState<Pool>(initialPool);
  const [type, setType] = useState(initialType ?? "");
  const [savedType, setSavedType] = useState(initialType ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);

  const run = (label: string, fn: () => Promise<ReviewResult>, okText: (r: Extract<ReviewResult, { ok: true }>) => string) => {
    setBusy(label);
    setMsg(null);
    start(async () => {
      const r = await fn();
      if (r.ok) {
        setPool(r.pool);
        setSavedType(r.pageType ?? "");
        setMsg({ ok: true, text: okText(r) });
      } else {
        setMsg({ ok: false, text: r.error });
      }
      setBusy(null);
    });
  };

  const changePool = (to: Pool) =>
    run(to, () => reviewPage(id, to, type), (r) => DONE_MSG[r.pool] + (r.pageType ? ` · ${PAGE_TYPE_LABEL[r.pageType]}` : ""));
  const label = (key: string, text: string) => (busy === key ? "Đang lưu…" : text);

  // Ảnh đã được chuyển thư mục khi đổi pool
  const desk = inPool(p.screenshot_path, pool);
  const mob = inPool(p.mobile_path, pool);

  return (
    <figure className={`shot pool-${pool}`}>
      <div className="thumbs">
        <a href={desk ? imageUrl(desk) : p.url} target="_blank" rel="noreferrer" className="desk">
          {desk ? <img src={imageUrl(desk)} alt={p.title ?? p.url} loading="lazy" /> : <div className="noimg">Chưa có ảnh</div>}
        </a>
        {mob && (
          <a href={imageUrl(mob)} target="_blank" rel="noreferrer" className="mob" title="Ảnh mobile">
            <img src={imageUrl(mob)} alt="" loading="lazy" />
          </a>
        )}
      </div>
      <figcaption>
        {p.site && <Link href={`/admin/sites/${p.site.id}`} className="site">{p.site.title}</Link>}
        <a href={p.url} target="_blank" rel="noreferrer" className="muted path" title={p.title ?? ""}>{pathLabel(p.url)}</a>
    <div className={`review ${pending ? "busy" : ""}`} data-pool={pool}>
      <span className="tags">
        <span className={`badge ${pool}`}>{POOL_LABEL[pool]}</span>
        {savedType && <span className="badge">{PAGE_TYPE_LABEL[savedType] ?? savedType}</span>}
        {aiFound && <span className="badge">AI</span>}
      </span>
      {review && <>
      <select value={type} onChange={(e) => setType(e.target.value)} disabled={pending} aria-label="Loại trang">
        <option value="">— Loại trang —</option>
        {PAGE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <div className="btns">
        {pool !== "qualified" && (
          <button type="button" className="btn sm ok" disabled={pending} onClick={() => changePool("qualified")}>{label("qualified", "Duyệt")}</button>
        )}
        {pool !== "rejected" && (
          <button type="button" className="btn sm ghost" disabled={pending} onClick={() => changePool("rejected")}>{label("rejected", "Loại")}</button>
        )}
        {pool !== "unqualified" && (
          <button type="button" className="btn sm ghost" disabled={pending} onClick={() => changePool("unqualified")}>{label("unqualified", "Trả về pool")}</button>
        )}
        {type !== savedType && (
          <button type="button" className="btn sm ghost" disabled={pending}
            onClick={() => run("type", () => setPageType(id, type), (r) => r.pageType ? `Đã lưu loại: ${PAGE_TYPE_LABEL[r.pageType]}` : "Đã bỏ loại trang")}>
            {label("type", "Lưu loại")}
          </button>
        )}
      </div>
      </>}
      {msg && <p className={msg.ok ? "msg ok" : "msg err"} role="status">{msg.text}</p>}
    </div>
      </figcaption>
    </figure>
  );
}
