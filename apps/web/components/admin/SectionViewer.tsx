"use client";
import { useEffect, useRef, useState } from "react";
import { analyzeSection } from "../../app/admin/section-actions";
import type { SectionAnalysis } from "../../lib/section-analysis";
import { imageUrl } from "../../lib/supabase";
import { save } from "./DownloadMenu";
import Icon from "./Icon";
export interface SectionItem { i: number; path: string; y: number; height: number; tag: string; heading?: string; part?: number; analysis?: SectionAnalysis }
type Device = "desktop" | "mobile";
const name = (host: string, device: Device, s: SectionItem) => `${host}-${device}-section-${String(s.i).padStart(2, "0")}.jpg`;
/** Xem ảnh từng section của một trang, tải riêng từng section hoặc tất cả. */
export default function SectionViewer({ pageId, host, sections, fallback }: {
  pageId: number;
  host: string;
  sections: Record<Device, SectionItem[]>;
  fallback: Record<Device, string | null>; // ảnh toàn trang, dùng khi trang chưa có ảnh section
}) {
  const has = (d: Device) => sections[d].length > 0 || Boolean(fallback[d]);
  const [device, setDevice] = useState<Device>(has("desktop") ? "desktop" : "mobile");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, SectionAnalysis>>({});
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const started = useRef(new Set<string>());
  const key = (d: Device, i: number) => `${d}-${i}`;
  const run = async (d: Device, i: number) => {
    const k = key(d, i);
    setPending((p) => new Set(p).add(k));
    setErrors((e) => { const { [k]: _, ...rest } = e; return rest; });
    const r = await analyzeSection(pageId, d, i);
    if (r.ok) setResults((x) => ({ ...x, [k]: r.analysis }));
    else setErrors((e) => ({ ...e, [k]: r.error }));
    setPending((p) => { const n = new Set(p); n.delete(k); return n; });
  };
  // Tự phân tích lần lượt các section chưa có kết quả của thiết bị đang xem (mỗi section thử 1 lần mỗi lần mở trang).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const s of sections[device]) {
        const k = key(device, s.i);
        if (cancelled) return;
        if (s.analysis || started.current.has(k)) continue;
        started.current.add(k);
        await run(device, s.i);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device]);
  const list: SectionItem[] = sections[device].length
    ? sections[device]
    : fallback[device] ? [{ i: 1, path: fallback[device]!, y: 0, height: 0, tag: "toàn trang" }] : [];
  const downloadAll = async () => {
    setBusy(true);
    for (const [k, s] of list.entries()) {
      if (k) await new Promise((r) => setTimeout(r, 400));
      await save(s.path, name(host, device, s));
    }
    setBusy(false);
  };
  return (
    <div className="sv">
      <div className="sv-bar">
        <div className="sv-tabs" role="tablist">
          {(["desktop", "mobile"] as Device[]).filter(has).map((d) => (
            <button key={d} type="button" role="tab" aria-selected={device === d} className={device === d ? "on" : ""} onClick={() => setDevice(d)}>
              {d === "desktop" ? "Desktop" : "Mobile"} · {sections[d].length || 1}
            </button>
          ))}
        </div>
        {list.length > 0 && (
          <button type="button" className="adm-btn" disabled={busy} onClick={downloadAll}>
            <Icon name="download" size={14} />{busy ? "Đang tải…" : `Tải tất cả (${list.length})`}
          </button>
        )}
      </div>
      {list.length === 0 && <div className="adm-emptybox"><b>Chưa có ảnh section</b><span>Bấm “Chụp lại section” để extension chụp.</span></div>}
      <ol className={`sv-list ${device}`}>
        {list.map((s) => (
          <li key={s.path} className="sv-item">
            <div className="sv-head">
              <span className="sv-n">{String(s.i).padStart(2, "0")}</span>
              <b>{s.heading || s.tag}</b>
              <small>{s.tag}{s.part ? ` · phần ${s.part}` : ""}{s.height ? ` · ${s.height}px` : ""}</small>
              <button type="button" className="sv-dl" onClick={() => save(s.path, name(host, device, s))} aria-label={`Tải section ${s.i}`}>
                <Icon name="download" size={14} />Tải
              </button>
            </div>
            {sections[device].length > 0 && (() => {
              const k = key(device, s.i);
              const a = results[k] ?? s.analysis;
              return (
                <div className="sv-ai">
                  {a ? (
                    <>
                      <p>{a.content}</p>
                      <div className="sv-chips">
                        <span className={a.has_image ? "on" : ""}>Hình ảnh: {a.has_image ? "có" : "không"}</span>
                        <span className={a.has_text ? "on" : ""}>Chữ: {a.has_text ? "có" : "không"}</span>
                        <span className={a.has_heading ? "on" : ""}>Heading: {a.has_heading ? "có" : "không"}</span>
                        <span className="on">{a.columns} cột</span>
                        <span className={a.asymmetric ? "on" : ""}>{a.asymmetric ? "Bất đối xứng" : "Đối xứng"}</span>
                      </div>
                    </>
                  ) : pending.has(k) ? <small>AI đang phân tích…</small> : null}
                  {errors[k] && <small className="sv-err">Lỗi: {errors[k]}</small>}
                  <button type="button" className="sv-dl" disabled={pending.has(k)} onClick={() => run(device, s.i)}>
                    {a ? "Phân tích lại" : "Phân tích AI"}
                  </button>
                </div>
              );
            })()}
            <a href={imageUrl(s.path)} target="_blank" rel="noreferrer" className="sv-img">
              <img src={imageUrl(s.path)} alt={s.heading || s.tag} loading="lazy" />
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}
