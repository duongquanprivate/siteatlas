"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deletePage, reviewPage } from "../../app/admin/review-actions";
import { PAGE_TYPES, PAGE_TYPE_LABEL, suggestPageType } from "../../lib/page-types";
import { imageUrl } from "../../lib/supabase";
import Icon from "./Icon";
import DownloadMenu from "./DownloadMenu";

export interface DeckItem {
  id: number;
  url: string;
  title: string | null;
  screenshot_path: string;
  mobile_path: string | null;
  page_type: string | null;
  found_by: string;
  site: { id: number; title: string; url: string } | null;
}

type View = "both" | "desktop" | "mobile";
type Done = { item: DeckItem; kind: "approved" | "deleted"; type: string; index: number };
type Toast = { text: string; tone: "ok" | "no" | "err"; undo?: Done };
/** Xoá được hoãn lại chừng này để kịp bấm Hoàn tác; hết hạn mới xoá file thật. */
const DELETE_DELAY_MS = 6000;

const VIEWS: [View, string][] = [["both", "Cả hai"], ["desktop", "Desktop"], ["mobile", "Mobile"]];

function pathOf(url: string) {
  const u = new URL(url);
  return (u.pathname === "/" ? "Trang chủ" : u.pathname) + (u.hash.startsWith("#state-") ? " · trạng thái UI" : "");
}

export default function ReviewDeck({ items: initial, total, siteFilter }: { items: DeckItem[]; total: number; siteFilter: string | null }) {
  const router = useRouter();
  const [queue, setQueue] = useState(initial);
  const [pos, setPos] = useState(0);
  const [types, setTypes] = useState<Record<number, string>>(() =>
    Object.fromEntries(initial.map((x) => [x.id, x.page_type ?? suggestPageType(x.url) ?? ""])));
  const [view, setView] = useState<View>("both");
  const [decided, setDecided] = useState(0);
  const [history, setHistory] = useState<Done[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [inflight, setInflight] = useState(0);
  const deskRef = useRef<HTMLDivElement>(null);
  const mobRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingDeletes = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const item = queue[pos];
  const type = item ? types[item.id] ?? "" : "";
  const suggested = item ? suggestPageType(item.url) : null;
  const isState = item ? new URL(item.url).hash.startsWith("#state-") : false;
  const hasMobile = Boolean(item?.mobile_path);
  const effectiveView: View = !hasMobile ? "desktop" : view;

  const showToast = (t: Toast) => {
    clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = setTimeout(() => setToast(null), t.undo ? 6000 : 4000);
  };

  // Về đầu ảnh và tải trước 2 ảnh kế tiếp
  useEffect(() => {
    deskRef.current?.scrollTo({ top: 0 });
    mobRef.current?.scrollTo({ top: 0 });
    for (const next of queue.slice(pos + 1, pos + 3)) {
      new Image().src = imageUrl(next.screenshot_path);
      if (next.mobile_path) new Image().src = imageUrl(next.mobile_path);
    }
  }, [pos, queue]);

  /** Bỏ ảnh hiện tại khỏi hàng đợi, nhớ để hoàn tác. */
  const takeOut = (done: Done) => {
    setQueue((q) => q.filter((x) => x.id !== done.item.id));
    setPos((p) => Math.min(p, queue.length - 2 < 0 ? 0 : queue.length - 2));
    setDecided((n) => n + 1);
    setHistory((h) => [...h, done]);
  };
  const putBack = (done: Done) => {
    setHistory((h) => h.filter((x) => x !== done));
    setQueue((q) => {
      const rest = q.filter((x) => x.id !== done.item.id);
      const at = Math.min(done.index, rest.length);
      return [...rest.slice(0, at), done.item, ...rest.slice(at)];
    });
    setPos(Math.min(done.index, queue.length));
    setDecided((n) => n - 1);
    setTypes((t) => ({ ...t, [done.item.id]: done.type }));
  };

  const approve = useCallback(() => {
    if (!item) return;
    const chosen = types[item.id] ?? "";
    const done: Done = { item, kind: "approved", type: chosen, index: pos };
    takeOut(done);
    showToast({ text: `Đã duyệt${chosen ? ` · ${PAGE_TYPE_LABEL[chosen]}` : ""}`, tone: "ok", undo: done });
    setInflight((n) => n + 1);
    reviewPage(item.id, "qualified", chosen).then((r) => {
      setInflight((n) => n - 1);
      if (!r.ok) { putBack(done); showToast({ text: `Không lưu được: ${r.error}`, tone: "err" }); }
    });
  }, [item, pos, queue.length, types]);

  const runDelete = (done: Done) => {
    pendingDeletes.current.delete(done.item.id);
    setInflight((n) => n + 1);
    deletePage(done.item.id).then((r) => {
      setInflight((n) => n - 1);
      if (!r.ok) { putBack(done); showToast({ text: `Không xoá được: ${r.error}`, tone: "err" }); }
    });
  };

  /** Xoá: ảnh biến mất ngay; file chỉ bị xoá thật sau 6 giây nếu không bấm Hoàn tác. */
  const remove = useCallback(() => {
    if (!item) return;
    const done: Done = { item, kind: "deleted", type: types[item.id] ?? "", index: pos };
    takeOut(done);
    showToast({ text: "Đã xoá ảnh", tone: "no", undo: done });
    pendingDeletes.current.set(item.id, setTimeout(() => runDelete(done), DELETE_DELAY_MS));
  }, [item, pos, queue.length, types]);

  // Rời trang khi còn lệnh xoá đang chờ: xoá luôn
  useEffect(() => {
    const flush = () => {
      for (const [id, t] of pendingDeletes.current) { clearTimeout(t); deletePage(id); }
      pendingDeletes.current.clear();
    };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, []);

  const skip = useCallback(() => {
    if (!item || queue.length < 2) return;
    setQueue((q) => [...q.filter((x) => x.id !== item.id), item]);
  }, [item, queue.length]);

  const undo = useCallback((d?: Done) => {
    const last = d ?? history[history.length - 1];
    if (!last) return;
    if (last.kind === "deleted") {
      const t = pendingDeletes.current.get(last.item.id);
      if (!t) { showToast({ text: "Ảnh đã bị xoá hẳn, không hoàn tác được", tone: "err" }); setHistory((h) => h.filter((x) => x !== last)); return; }
      clearTimeout(t);
      pendingDeletes.current.delete(last.item.id);
      putBack(last);
      showToast({ text: "Đã khôi phục ảnh", tone: "ok" });
      return;
    }
    putBack(last);
    showToast({ text: "Đã hoàn tác", tone: "ok" });
    setInflight((n) => n + 1);
    reviewPage(last.item.id, "unqualified", last.item.page_type ?? "").then((r) => {
      setInflight((n) => n - 1);
      if (!r.ok) showToast({ text: `Hoàn tác lỗi: ${r.error}`, tone: "err" });
    });
  }, [history, queue.length]);

  // Phím tắt cho bàn phím Type Cover
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === "a" || k === "enter") approve();
      else if (k === "x" || k === "delete" || k === "backspace") remove();
      else if (k === "s" || k === "arrowright") skip();
      else if (k === "z") undo();
      else if (k === "1") setView("both");
      else if (k === "2") setView("desktop");
      else if (k === "3") setView("mobile");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [approve, remove, skip, undo]);

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const remaining = total - decided;

  return (
    <div className="rv">
      <header className="rv-top">
        <Link href="/admin/pool" className="rv-iconbtn" aria-label="Thoát"><Icon name="x" size={22} /></Link>
        <div className="rv-progress">
          <b>{Math.max(0, remaining)}</b> ảnh chờ duyệt{siteFilter ? ` · ${siteFilter}` : ""}
          <span className="rv-bar"><i style={{ width: `${total ? (decided / total) * 100 : 0}%` }} /></span>
        </div>
        {hasMobile && (
          <div className="rv-seg" role="tablist" aria-label="Chế độ xem">
            {VIEWS.map(([v, l]) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{l}</button>
            ))}
          </div>
        )}
        <span className={`rv-sync ${inflight ? "busy" : ""}`}>{inflight ? "Đang lưu…" : "Đã lưu"}</span>
        <button type="button" className="rv-iconbtn" onClick={fullscreen} aria-label="Toàn màn hình"><Icon name="expand" size={20} /></button>
      </header>

      {!item ? (
        <div className="rv-empty">
          <b>Hết ảnh chờ duyệt{siteFilter ? " của website này" : ""}</b>
          <p className="muted">Đã xử lý {decided} ảnh trong lượt này.</p>
          <div className="rv-empty-actions">
            {history.length > 0 && <button type="button" className="rv-btn" onClick={() => undo()}><Icon name="undo" size={20} />Hoàn tác ảnh cuối</button>}
            <button type="button" className="rv-btn" onClick={() => { setDecided(0); setHistory([]); router.refresh(); }}>Tải thêm ảnh</button>
            <Link href="/admin/pool?pool=qualified" className="rv-btn ok">Xem ảnh đã duyệt</Link>
          </div>
        </div>
      ) : (
        <div className="rv-body">
          <section className={`rv-stage v-${effectiveView}`}>
            {effectiveView !== "mobile" && (
              <div className="rv-shot desk" ref={deskRef}>
                <img src={imageUrl(item.screenshot_path)} alt={item.title ?? item.url} draggable={false} />
              </div>
            )}
            {effectiveView !== "desktop" && item.mobile_path && (
              <div className="rv-shot mob" ref={mobRef}>
                <div className="rv-phone"><img src={imageUrl(item.mobile_path)} alt="Bản mobile" draggable={false} /></div>
              </div>
            )}
          </section>

          <aside className="rv-panel">
            <div className="rv-info">
              <div className="rv-site">{item.site?.title ?? "—"}</div>
              <a href={item.url} target="_blank" rel="noreferrer" className="rv-path">{pathOf(item.url)}<Icon name="external" size={14} /></a>
              <Link href={`/admin/pages/${item.id}`} className="rv-recap"><Icon name="images" size={16} />Xem section</Link>
              <DownloadMenu variant="deck" url={item.url} desktopPath={item.screenshot_path} mobilePath={item.mobile_path} />
              {!isState && (
                <a href={`${item.url.split("#")[0]}#siteatlas-recapture=${item.id}`} target="_blank" rel="noreferrer" className="rv-recap">
                  <Icon name="refresh" size={16} />Chụp lại section
                </a>
              )}
              <div className="rv-flags">
                {item.found_by === "simulator" && <span>AI simulator</span>}
                {item.found_by === "extension" && <span>Extension</span>}
                {isState && <span>Trạng thái UI</span>}
                {!hasMobile && !isState && <span>Không có mobile</span>}
              </div>
            </div>

            <div className="rv-types">
              <div className="rv-label">Loại trang {suggested && type === suggested && <em>· gợi ý từ URL</em>}</div>
              <div className="rv-chips">
                {PAGE_TYPES.map(([v, l]) => (
                  <button key={v} type="button" className={type === v ? "on" : ""} aria-pressed={type === v}
                    onClick={() => setTypes((t) => ({ ...t, [item.id]: t[item.id] === v ? "" : v }))}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="rv-actions">
              <button type="button" className="rv-act no" onClick={remove}><Icon name="trash" size={26} /><span>Xoá</span></button>
              <button type="button" className="rv-act skip" onClick={skip} disabled={queue.length < 2}><Icon name="arrow" size={24} /><span>Bỏ qua</span></button>
              <button type="button" className="rv-act ok" onClick={approve}><Icon name="check" size={28} /><span>Duyệt</span></button>
            </div>
          </aside>
        </div>
      )}

      {toast && (
        <div className={`rv-toast ${toast.tone}`} role="status">
          <span>{toast.text}</span>
          {toast.undo && <button type="button" onClick={() => { const u = toast.undo; setToast(null); undo(u); }}>Hoàn tác</button>}
        </div>
      )}
    </div>
  );
}
